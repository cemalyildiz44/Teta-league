-- Team activity log, offer expiry and clearer notifications.
--
-- 1. team_events: who did what to which team (invites, accepts, rejects, cancels, expiries, leaves, kicks). Only the
--    database functions below write to it; admins and the team's captains can read it. Existing transfers and closed
--    memberships are backfilled so the log is useful from day one.
-- 2. Offers nobody answers expire after team_offer_expiry() (7 days) and stop using a transfer slot.
-- 3. enforce_transfer_flow: the automatic cancellation of a player's other offers when they accept one (and the
--    expiry above) used to hit "Only the sender (Captain) or ADMIN can cancel this transfer", so a player with two
--    pending offers could not accept either. Those system cancellations are now allowed through a session flag that
--    only the functions below set.
-- 4. Notifications (no new enum values: kicks use TRANSFER_KICKED, leaves and expiries use SYSTEM_MESSAGE with a
--    reference_type of PLAYER_LEFT / TRANSFER_EXPIRED) name the player ("X davetini kabul etti ...") and captains are told when a player leaves or is
--    removed.
-- Slot rules are unchanged: 5 slots per limited window, APPROVED and PENDING_PLAYER offers use one, first-timers are
-- exempt; the only difference is that a PENDING_PLAYER offer older than team_offer_expiry() no longer counts.

CREATE OR REPLACE FUNCTION public.team_offer_expiry() RETURNS interval
LANGUAGE sql IMMUTABLE AS $$ SELECT interval '7 days' $$;

CREATE TABLE IF NOT EXISTS public.team_events (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    team_id     UUID NOT NULL,
    season_id   UUID,
    event_type  TEXT NOT NULL CHECK (event_type IN (
        'INVITE_SENT', 'INVITE_ACCEPTED', 'INVITE_REJECTED', 'INVITE_CANCELLED', 'INVITE_EXPIRED',
        'PLAYER_LEFT', 'PLAYER_KICKED', 'MEMBERSHIP_ENDED')),
    actor_id    UUID,
    player_id   UUID,
    transfer_id UUID,
    details     JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS idx_team_events_team ON public.team_events (team_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_team_events_player ON public.team_events (player_id, created_at DESC);
ALTER TABLE public.team_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins read team events" ON public.team_events;
CREATE POLICY "Admins read team events" ON public.team_events FOR SELECT TO authenticated
USING (has_role('ADMIN'::user_role_enum) OR has_role('SUPER_ADMIN'::user_role_enum));

DROP POLICY IF EXISTS "Captains read own team events" ON public.team_events;
CREATE POLICY "Captains read own team events" ON public.team_events FOR SELECT TO authenticated
USING (EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = (SELECT auth.uid()) AND ur.role = 'CAPTAIN' AND ur.is_active = true AND ur.team_id = team_events.team_id
));

REVOKE ALL ON public.team_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.team_events TO authenticated;

CREATE OR REPLACE FUNCTION public.log_team_event(
    p_team_id UUID, p_season_id UUID, p_type TEXT, p_actor_id UUID, p_player_id UUID, p_transfer_id UUID, p_details JSONB DEFAULT '{}'::jsonb
) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $$
    INSERT INTO public.team_events (team_id, season_id, event_type, actor_id, player_id, transfer_id, details)
    VALUES (p_team_id, p_season_id, p_type, p_actor_id, p_player_id, p_transfer_id, COALESCE(p_details, '{}'::jsonb));
$$;

CREATE OR REPLACE FUNCTION public.notify_team_captains(
    p_team_id UUID, p_type TEXT, p_title TEXT, p_body TEXT, p_ref_type TEXT, p_ref_id UUID, p_exclude UUID DEFAULT NULL
) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $$
    INSERT INTO public.notifications (user_id, type, title, body, reference_type, reference_id, is_read)
    SELECT DISTINCT ur.user_id, p_type::notification_type_enum, p_title, p_body, p_ref_type, p_ref_id, false
    FROM public.user_roles ur
    WHERE ur.team_id = p_team_id AND ur.role = 'CAPTAIN' AND ur.is_active = true
      AND ur.user_id IS DISTINCT FROM p_exclude;
$$;

REVOKE EXECUTE ON FUNCTION public.log_team_event(UUID, UUID, TEXT, UUID, UUID, UUID, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.notify_team_captains(UUID, TEXT, TEXT, TEXT, TEXT, UUID, UUID) FROM PUBLIC, anon, authenticated;

-- Cancels offers nobody answered. Called by send_team_invite and by the captain and notification pages.
CREATE OR REPLACE FUNCTION public.expire_stale_team_offers() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
    v_count INT;
BEGIN
    PERFORM set_config('app.transfer_system_cancel', 'true', true);
    WITH expired AS (
        UPDATE public.transfers
        SET status = 'CANCELLED', updated_at = CURRENT_TIMESTAMP
        WHERE status = 'PENDING_PLAYER' AND created_at < CURRENT_TIMESTAMP - public.team_offer_expiry()
        RETURNING id, to_team_id, season_id, player_id, requested_by
    ), ev AS (
        INSERT INTO public.team_events (team_id, season_id, event_type, actor_id, player_id, transfer_id, details)
        SELECT e.to_team_id, e.season_id, 'INVITE_EXPIRED', NULL, e.player_id, e.id, jsonb_build_object('reason', 'no answer in 7 days')
        FROM expired e
    ), nt AS (
        INSERT INTO public.notifications (user_id, type, title, body, reference_type, reference_id, is_read)
        SELECT e.requested_by, 'SYSTEM_MESSAGE', 'Davet Süresi Doldu',
               COALESCE(p.username, 'Bir oyuncu') || ' için gönderdiğin davet 7 gün içinde cevaplanmadığı için iptal edildi; transfer slotun geri verildi.',
               'TRANSFER_EXPIRED', e.id, false
        FROM expired e LEFT JOIN public.profiles p ON p.id = e.player_id
        WHERE e.requested_by IS NOT NULL
    ), rd AS (
        UPDATE public.notifications SET is_read = true
        WHERE type = 'TRANSFER_OFFER' AND reference_id IN (SELECT id FROM expired)
    )
    SELECT COUNT(*) INTO v_count FROM expired;
    PERFORM set_config('app.transfer_system_cancel', 'false', true);
    RETURN v_count;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.expire_stale_team_offers() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.expire_stale_team_offers() TO authenticated;


CREATE OR REPLACE FUNCTION public.enforce_transfer_flow()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
    IF TG_OP = 'INSERT' THEN
        -- quota_exempt may only be set by send_team_invite (or an admin); direct inserts cannot claim it
        IF NEW.quota_exempt
           AND COALESCE(current_setting('app.quota_exempt_allowed', true), '') <> 'true'
           AND NOT (has_role('ADMIN') OR has_role('SUPER_ADMIN')) THEN
            NEW.quota_exempt := false;
        END IF;

        IF NEW.from_team_id IS NOT DISTINCT FROM NEW.to_team_id THEN
            RAISE EXCEPTION 'Source and target teams cannot be the same.';
        END IF;

        IF NEW.from_team_id IS NOT NULL THEN
            IF NOT EXISTS (
                SELECT 1
                FROM team_memberships
                WHERE player_id = NEW.player_id
                  AND season_id = NEW.season_id
                  AND team_id = NEW.from_team_id
                  AND left_at IS NULL
            ) THEN
                RAISE EXCEPTION
                  'Player must be an active member of from_team_id in this season.';
            END IF;
        END IF;

        IF NOT (has_role('ADMIN') OR has_role('SUPER_ADMIN')) THEN
            IF auth.uid() IS NOT NULL
               AND NEW.requested_by != auth.uid() THEN
                RAISE EXCEPTION 'requested_by must be current user';
            END IF;

            IF NEW.status != 'PENDING_PLAYER' THEN
                RAISE EXCEPTION 'New transfers must be PENDING_PLAYER';
            END IF;

            IF NEW.admin_id IS NOT NULL OR NEW.admin_acted_at IS NOT NULL THEN
                RAISE EXCEPTION 'Cannot set admin fields on insert';
            END IF;

            IF NEW.player_responded_at IS NOT NULL OR NEW.player_note IS NOT NULL THEN
                RAISE EXCEPTION 'Cannot set player response fields on insert';
            END IF;

            IF NEW.effective_at IS NOT NULL THEN
                RAISE EXCEPTION 'Cannot set effective_at on insert';
            END IF;
        END IF;

    ELSIF TG_OP = 'UPDATE' THEN
        IF NEW.status = 'APPROVED' AND OLD.status != 'APPROVED' THEN
            -- Allow if it is the player accepting their own transfer, OR an admin.
            IF NOT ( (auth.uid() IS NOT NULL AND auth.uid() = NEW.player_id) OR has_role('ADMIN') OR has_role('SUPER_ADMIN') ) THEN
                RAISE EXCEPTION 'Only the player or ADMIN can approve this transfer.';
            END IF;
        END IF;
        
        IF NEW.status = 'REJECTED' AND OLD.status != 'REJECTED' THEN
            IF NOT ( (auth.uid() IS NOT NULL AND auth.uid() = NEW.player_id) OR has_role('ADMIN') OR has_role('SUPER_ADMIN') ) THEN
                RAISE EXCEPTION 'Only the player or ADMIN can reject this transfer.';
            END IF;
        END IF;
        
        IF NEW.status = 'CANCELLED' AND OLD.status != 'CANCELLED' THEN
            IF NOT ( (auth.uid() IS NOT NULL AND auth.uid() = NEW.requested_by) OR has_role('ADMIN') OR has_role('SUPER_ADMIN')
                     OR COALESCE(current_setting('app.transfer_system_cancel', true), '') = 'true' ) THEN
                RAISE EXCEPTION 'Only the sender (Captain) or ADMIN can cancel this transfer.';
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_team_transfer_slots(p_team_id uuid, p_season_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(total_slots integer, used_slots integer, remaining_slots integer, is_window_open boolean, window_id uuid, window_name text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_season_id UUID := p_season_id;
    v_window RECORD;
    v_used_count INT := 0;
BEGIN
    -- 1. Resolve season if not provided
    IF v_season_id IS NULL THEN
        SELECT id INTO v_season_id
        FROM public.seasons
        WHERE status = 'ACTIVE'
        LIMIT 1;

        IF v_season_id IS NULL THEN
            SELECT id INTO v_season_id
            FROM public.seasons
            ORDER BY created_at DESC
            LIMIT 1;
        END IF;
    END IF;

    IF v_season_id IS NULL THEN
        RETURN QUERY SELECT 5, 0, 5, false, NULL::UUID, 'Sezon Bulunamadı'::TEXT;
        RETURN;
    END IF;

    -- 2. Check for currently open/active transfer window
    SELECT id, name, is_open, start_date, end_date, is_unlimited
    INTO v_window
    FROM public.transfer_windows
    WHERE season_id = v_season_id
      AND is_open = true
      AND start_date <= CURRENT_TIMESTAMP
      AND end_date >= CURRENT_TIMESTAMP
    ORDER BY start_date DESC, created_at DESC
    LIMIT 1;

    -- Rule 1: Transfer dönemi açıkken
    IF FOUND THEN
        IF v_window.is_unlimited THEN
            -- Sınırsız transfer döneminde kota sınırsızdır
            RETURN QUERY SELECT 999, 0, 999, true, v_window.id, v_window.name;
        ELSE
            -- Normal transfer döneminde: APPROVED ve PENDING_PLAYER transferler anlık olarak slot tüketir!
            SELECT COUNT(*)::INT INTO v_used_count
            FROM public.transfers
            WHERE to_team_id = p_team_id
              AND transfer_window_id = v_window.id
              AND NOT quota_exempt
              AND (status = 'APPROVED' OR (status = 'PENDING_PLAYER' AND created_at > CURRENT_TIMESTAMP - public.team_offer_expiry()));

            RETURN QUERY SELECT 
                5, 
                v_used_count, 
                GREATEST(0, 5 - v_used_count), 
                true, 
                v_window.id, 
                v_window.name;
        END IF;
        RETURN;
    END IF;

    -- Rule 2: Transfer dönemi kapalıyken en son penceredeki APPROVED transferler slot tüketir.
    SELECT id, name, is_open, start_date, end_date, is_unlimited
    INTO v_window
    FROM public.transfer_windows
    WHERE season_id = v_season_id
    ORDER BY start_date DESC, created_at DESC
    LIMIT 1;

    IF FOUND THEN
        IF v_window.is_unlimited THEN
            RETURN QUERY SELECT 999, 0, 999, false, v_window.id, v_window.name;
            RETURN;
        ELSE
            SELECT COUNT(*)::INT INTO v_used_count
            FROM public.transfers
            WHERE to_team_id = p_team_id
              AND transfer_window_id = v_window.id
              AND NOT quota_exempt
              AND status = 'APPROVED';

            RETURN QUERY SELECT 
                5, 
                v_used_count, 
                GREATEST(0, 5 - v_used_count), 
                false, 
                v_window.id, 
                v_window.name;
            RETURN;
        END IF;
    END IF;

    -- Varsayılan: Henüz pencere tanımlanmamışsa 5/5
    RETURN QUERY SELECT 5, 0, 5, false, NULL::UUID, 'Pencere Yok'::TEXT;
    RETURN;
END;
$function$;

CREATE OR REPLACE FUNCTION public.send_team_invite(p_player_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_captain_team_id UUID;
    v_window RECORD;
    v_league_team RECORD;
    v_existing_membership RECORD;
    v_source_team_id UUID := NULL;
    v_team_name TEXT;
    v_transfer_id UUID;
    v_approved_transfers INT := 0;
    v_pending_transfers INT := 0;
    v_first_timer BOOLEAN := false;
BEGIN
    IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
    
    -- SECURITY HARDENING: Check caller profile status
    IF (SELECT status FROM public.profiles WHERE id = auth.uid()) != 'ACTIVE' THEN
        RAISE EXCEPTION 'Hesabınız aktif olmadığı için bu işlemi yapamazsınız.';
    END IF;

    IF auth.uid() = p_player_id THEN RAISE EXCEPTION 'You cannot invite yourself.'; END IF;

    -- Free the slots of offers that were never answered before counting
    PERFORM public.expire_stale_team_offers();

    -- Validate Captain
    SELECT team_id INTO v_captain_team_id
    FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role = 'CAPTAIN'
      AND is_active = true;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'You must be an active captain to send an invite.';
    END IF;

    -- Check window (must be open and active in current timestamp)
    SELECT id, season_id, is_unlimited INTO v_window
    FROM public.transfer_windows
    WHERE is_open = true
      AND start_date <= CURRENT_TIMESTAMP
      AND end_date >= CURRENT_TIMESTAMP
    ORDER BY start_date DESC, created_at DESC
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No active transfer window.';
    END IF;

    -- Validate team in season and acquire row lock to prevent race condition on slots
    SELECT league_id INTO v_league_team
    FROM public.league_teams
    WHERE team_id = v_captain_team_id
      AND season_id = v_window.season_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Your team is not registered in a league for the current season.';
    END IF;

    -- A player who has never played for any team on TETA League (current or archived seasons) does not use a
    -- transfer slot: the offer is marked quota_exempt and skips the quota check.
    v_first_timer := NOT EXISTS (SELECT 1 FROM public.team_memberships WHERE player_id = p_player_id)
        AND NOT EXISTS (SELECT 1 FROM public.player_legacy_career_stats WHERE player_id = p_player_id AND deleted_at IS NULL);

    -- Enforce 5-slot quota per transfer window ONLY IF window is NOT unlimited
    IF NOT v_window.is_unlimited AND NOT v_first_timer THEN
        SELECT COUNT(*) INTO v_approved_transfers
        FROM public.transfers
        WHERE to_team_id = v_captain_team_id
          AND transfer_window_id = v_window.id
          AND NOT quota_exempt
          AND status = 'APPROVED';

        SELECT COUNT(*) INTO v_pending_transfers
        FROM public.transfers
        WHERE to_team_id = v_captain_team_id
          AND transfer_window_id = v_window.id
          AND NOT quota_exempt
          AND status = 'PENDING_PLAYER';

        IF (v_approved_transfers + v_pending_transfers) >= 5 THEN
            RAISE EXCEPTION 'Takımınızın bu transfer dönemi için transfer slotu dolmuştur (Maksimum 5 transfer).';
        END IF;
    END IF;

    -- Check if player exists
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_player_id) THEN
        RAISE EXCEPTION 'Player not found.';
    END IF;

    -- Check player's current membership for this season
    SELECT id, team_id INTO v_existing_membership
    FROM public.team_memberships
    WHERE player_id = p_player_id
      AND season_id = v_window.season_id
      AND left_at IS NULL
    FOR UPDATE;

    IF FOUND THEN
        IF v_existing_membership.team_id = v_captain_team_id THEN
            RAISE EXCEPTION 'Player is already in your team.';
        END IF;
        v_source_team_id := v_existing_membership.team_id;
    END IF;

    -- Check duplicate pending invite
    IF EXISTS (
        SELECT 1
        FROM public.transfers
        WHERE player_id = p_player_id
          AND to_team_id = v_captain_team_id
          AND status = 'PENDING_PLAYER'
        FOR UPDATE
    ) THEN
        RAISE EXCEPTION 'A pending invite to this player already exists.';
    END IF;

    -- Insert Transfer (the flag is only honoured for inserts made by this function, see enforce_transfer_flow)
    PERFORM set_config('app.quota_exempt_allowed', 'true', true);
    INSERT INTO public.transfers (
        transfer_window_id, season_id, player_id, from_team_id, to_team_id, requested_by, status, quota_exempt
    ) VALUES (
        v_window.id, v_window.season_id, p_player_id, v_source_team_id, v_captain_team_id, auth.uid(), 'PENDING_PLAYER', v_first_timer
    ) RETURNING id INTO v_transfer_id;
    PERFORM set_config('app.quota_exempt_allowed', 'false', true);

    -- Get team name for notification
    SELECT name INTO v_team_name FROM public.teams WHERE id = v_captain_team_id;

    -- Insert Notification
    INSERT INTO public.notifications (
        user_id, type, title, body, reference_type, reference_id, is_read
    ) VALUES (
        p_player_id,
        'TRANSFER_OFFER',
        'Takım Daveti',
        COALESCE(v_team_name, 'Bir takım') || ' seni kadrosuna davet etti.',
        'TRANSFER',
        v_transfer_id,
        false
    );

    PERFORM public.log_team_event(v_captain_team_id, v_window.season_id, 'INVITE_SENT', auth.uid(), p_player_id, v_transfer_id,
        jsonb_build_object('quota_exempt', v_first_timer, 'from_team_id', v_source_team_id, 'window_id', v_window.id));
END;
$function$;

CREATE OR REPLACE FUNCTION public.accept_team_invite(p_transfer_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_transfer RECORD;
    v_current_membership RECORD;
    v_league_id UUID;
    v_season_max INT;
    v_count INT;
    v_window RECORD;
    v_exempt BOOLEAN := false;
    v_player_name TEXT;
    v_team_name TEXT;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Unauthorized';
    END IF;

    -- SECURITY HARDENING: Check caller profile status
    IF (SELECT status FROM public.profiles WHERE id = auth.uid()) != 'ACTIVE' THEN
        RAISE EXCEPTION 'Hesabınız aktif olmadığı için bu işlemi yapamazsınız.';
    END IF;

    -- Lock the transfer
    SELECT * INTO v_transfer
    FROM public.transfers
    WHERE id = p_transfer_id
    FOR UPDATE;

    IF NOT FOUND THEN 
        RAISE EXCEPTION 'Transfer not found'; 
    END IF;

    IF v_transfer.player_id != auth.uid() THEN 
        RAISE EXCEPTION 'Unauthorized: Not your transfer'; 
    END IF;

    IF v_transfer.status != 'PENDING_PLAYER' THEN
        RAISE EXCEPTION 'Transfer is no longer valid or has already been responded to.';
    END IF;

    IF v_transfer.created_at < CURRENT_TIMESTAMP - public.team_offer_expiry() THEN
        RAISE EXCEPTION 'Bu davetin süresi dolmuş (7 gün içinde cevaplanmadı).';
    END IF;

    -- SECURITY & WINDOW HARDENING: Ensure the transfer window attached to this transfer is STILL OPEN and ACTIVE!
    SELECT id, is_unlimited INTO v_window
    FROM public.transfer_windows
    WHERE id = v_transfer.transfer_window_id
      AND season_id = v_transfer.season_id
      AND is_open = true
      AND start_date <= CURRENT_TIMESTAMP
      AND end_date >= CURRENT_TIMESTAMP;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Bu transfer teklifinin ait olduğu transfer penceresi kapalı veya süresi dolmuş.';
    END IF;

    -- The slot exemption only stands while the player is still a first-timer (they may have joined another
    -- team while this offer was pending).
    v_exempt := v_transfer.quota_exempt
        AND NOT EXISTS (SELECT 1 FROM public.team_memberships WHERE player_id = auth.uid())
        AND NOT EXISTS (SELECT 1 FROM public.player_legacy_career_stats WHERE player_id = auth.uid() AND deleted_at IS NULL);

    -- Check target league_team
    SELECT league_id INTO v_league_id
    FROM public.league_teams
    WHERE team_id = v_transfer.to_team_id
      AND season_id = v_transfer.season_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Target team is not active in this season.';
    END IF;

    -- If target window is limited, verify target team quota has not been exceeded
    IF NOT v_window.is_unlimited AND NOT v_exempt THEN
        IF (
            SELECT COUNT(*)
            FROM public.transfers
            WHERE to_team_id = v_transfer.to_team_id
              AND transfer_window_id = v_transfer.transfer_window_id
              AND NOT quota_exempt
              AND status = 'APPROVED'
        ) >= 5 THEN
            RAISE EXCEPTION 'Hedef takımın transfer kotası (5) dolmuştur.';
        END IF;
    END IF;

    -- Roster Max Check
    SELECT roster_max INTO v_season_max
    FROM public.seasons
    WHERE id = v_transfer.season_id;

    SELECT COUNT(*) INTO v_count
    FROM public.team_memberships
    WHERE team_id = v_transfer.to_team_id
      AND season_id = v_transfer.season_id
      AND left_at IS NULL;

    IF v_count >= v_season_max THEN
        RAISE EXCEPTION 'Target roster max reached.';
    END IF;

    -- Lock player's current membership for this season
    SELECT id, team_id INTO v_current_membership
    FROM public.team_memberships
    WHERE player_id = auth.uid()
      AND season_id = v_transfer.season_id
      AND left_at IS NULL
    FOR UPDATE;

    IF FOUND THEN
        IF v_current_membership.team_id = v_transfer.to_team_id THEN
            RAISE EXCEPTION 'You are already in this team.';
        END IF;
        
        -- Close the specific old membership
        UPDATE public.team_memberships
        SET left_at = CURRENT_TIMESTAMP
        WHERE id = v_current_membership.id;

        -- CAPTAIN ROLE CLEANUP: Revoke CAPTAIN role from source team
        UPDATE public.user_roles
        SET is_active = false,
            revoked_at = CURRENT_TIMESTAMP
        WHERE user_id = auth.uid()
          AND role = 'CAPTAIN'
          AND team_id = v_current_membership.team_id
          AND is_active = true;

        -- LEAGUE_TEAMS CAPTAIN CLEANUP:
        -- Reset captain_id to NULL only if it matches the transferring player for this exact season
        UPDATE public.league_teams
        SET captain_id = NULL
        WHERE team_id = v_current_membership.team_id
          AND season_id = v_transfer.season_id
          AND captain_id = auth.uid();
    END IF;

    -- Insert new membership
    INSERT INTO public.team_memberships (
        player_id, team_id, league_id, season_id, joined_at
    ) VALUES (
        auth.uid(),
        v_transfer.to_team_id,
        v_league_id,
        v_transfer.season_id,
        CURRENT_TIMESTAMP
    );

    -- Update transfer to APPROVED
    UPDATE public.transfers
    SET status = 'APPROVED',
        player_responded_at = CURRENT_TIMESTAMP,
        effective_at = CURRENT_TIMESTAMP,
        quota_exempt = v_exempt
    WHERE id = p_transfer_id;

    -- AUTO-CANCEL OTHER PENDING INVITES FOR THIS PLAYER:
    -- Frees reserved transfer quota for other teams offering to this player
    PERFORM set_config('app.transfer_system_cancel', 'true', true);
    WITH cancelled AS (
        UPDATE public.transfers
        SET status = 'CANCELLED',
            player_responded_at = CURRENT_TIMESTAMP
        WHERE player_id = auth.uid()
          AND season_id = v_transfer.season_id
          AND status = 'PENDING_PLAYER'
          AND id != p_transfer_id
        RETURNING id, to_team_id, season_id
    )
    INSERT INTO public.team_events (team_id, season_id, event_type, actor_id, player_id, transfer_id, details)
    SELECT c.to_team_id, c.season_id, 'INVITE_CANCELLED', auth.uid(), auth.uid(), c.id,
           jsonb_build_object('reason', 'player accepted another offer')
    FROM cancelled c;
    PERFORM set_config('app.transfer_system_cancel', 'false', true);

    -- Update notifications
    UPDATE public.notifications
    SET is_read = true
    WHERE reference_id = p_transfer_id
      AND type = 'TRANSFER_OFFER'
      AND user_id = auth.uid();

    SELECT username INTO v_player_name FROM public.profiles WHERE id = auth.uid();
    SELECT name INTO v_team_name FROM public.teams WHERE id = v_transfer.to_team_id;

    -- Create TRANSFER_ACCEPTED notification for captain
    INSERT INTO public.notifications (
        user_id, type, title, body, reference_type, reference_id, is_read
    ) VALUES (
        v_transfer.requested_by,
        'TRANSFER_ACCEPTED',
        'Davet Kabul Edildi',
        COALESCE(v_player_name, 'Bir oyuncu') || ' davetini kabul etti ve ' || COALESCE(v_team_name, 'takım') || ' kadrosuna katıldı.',
        'TRANSFER',
        p_transfer_id,
        false
    );

    PERFORM public.log_team_event(v_transfer.to_team_id, v_transfer.season_id, 'INVITE_ACCEPTED', auth.uid(), auth.uid(), p_transfer_id,
        jsonb_build_object('quota_exempt', v_exempt, 'from_team_id', v_transfer.from_team_id));
END;
$function$;

CREATE OR REPLACE FUNCTION public.reject_team_invite(p_transfer_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_transfer RECORD;
    v_player_name TEXT;
BEGIN
    IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;

    -- SECURITY HARDENING: Check caller profile status
    IF (SELECT status FROM public.profiles WHERE id = auth.uid()) != 'ACTIVE' THEN
        RAISE EXCEPTION 'Hesabınız aktif olmadığı için bu işlemi yapamazsınız.';
    END IF;

    SELECT * INTO v_transfer
    FROM public.transfers
    WHERE id = p_transfer_id
    FOR UPDATE;

    IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
    IF v_transfer.player_id != auth.uid() THEN RAISE EXCEPTION 'Unauthorized'; END IF;
    IF v_transfer.status != 'PENDING_PLAYER' THEN
        RAISE EXCEPTION 'Transfer is no longer valid.';
    END IF;

    UPDATE public.transfers
    SET status = 'REJECTED',
        player_responded_at = CURRENT_TIMESTAMP
    WHERE id = p_transfer_id;

    UPDATE public.notifications
    SET is_read = true
    WHERE reference_id = p_transfer_id
      AND type = 'TRANSFER_OFFER'
      AND user_id = auth.uid();

    SELECT username INTO v_player_name FROM public.profiles WHERE id = auth.uid();

    INSERT INTO public.notifications (
        user_id, type, title, body, reference_type, reference_id, is_read
    ) VALUES (
        v_transfer.requested_by,
        'TRANSFER_REJECTED',
        'Davet Reddedildi',
        COALESCE(v_player_name, 'Bir oyuncu') || ' davetini reddetti.',
        'TRANSFER',
        p_transfer_id,
        false
    );

    PERFORM public.log_team_event(v_transfer.to_team_id, v_transfer.season_id, 'INVITE_REJECTED', auth.uid(), auth.uid(), p_transfer_id, '{}'::jsonb);
END;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_team_invite(p_transfer_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_transfer RECORD;
    v_is_captain BOOLEAN := false;
    v_is_admin BOOLEAN := false;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Unauthorized';
    END IF;

    -- SECURITY HARDENING: Check caller profile status
    IF (SELECT status FROM public.profiles WHERE id = auth.uid()) != 'ACTIVE' THEN
        RAISE EXCEPTION 'Hesabınız aktif olmadığı için bu işlemi yapamazsınız.';
    END IF;

    -- Lock the transfer row to prevent concurrent acceptance / modification
    SELECT * INTO v_transfer
    FROM public.transfers
    WHERE id = p_transfer_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Transfer not found';
    END IF;

    -- Check if caller is the original requester, an active captain of the team, or an admin
    IF v_transfer.requested_by = auth.uid() THEN
        v_is_captain := true;
    ELSE
        SELECT EXISTS (
            SELECT 1 FROM public.user_roles
            WHERE user_id = auth.uid()
              AND team_id = v_transfer.to_team_id
              AND role = 'CAPTAIN'
              AND is_active = true
        ) INTO v_is_captain;

        SELECT EXISTS (
            SELECT 1 FROM public.user_roles
            WHERE user_id = auth.uid()
              AND role IN ('ADMIN', 'SUPER_ADMIN')
              AND is_active = true
        ) INTO v_is_admin;
    END IF;

    IF NOT v_is_captain AND NOT v_is_admin THEN
        RAISE EXCEPTION 'Unauthorized: Not your invite';
    END IF;

    IF v_transfer.status != 'PENDING_PLAYER' THEN
        RAISE EXCEPTION 'Invite cannot be cancelled at this state.';
    END IF;

    -- Set status to CANCELLED and update timestamp. The caller was authorised above (requester, captain of the
    -- team or admin), so the trigger's requester-only rule must not block a co-captain.
    PERFORM set_config('app.transfer_system_cancel', 'true', true);
    UPDATE public.transfers
    SET status = 'CANCELLED',
        updated_at = CURRENT_TIMESTAMP
    WHERE id = p_transfer_id;
    PERFORM set_config('app.transfer_system_cancel', 'false', true);

    -- Mark player's TRANSFER_OFFER notification as read
    UPDATE public.notifications
    SET is_read = true
    WHERE reference_id = p_transfer_id
      AND type = 'TRANSFER_OFFER'
      AND user_id = v_transfer.player_id;

    PERFORM public.log_team_event(v_transfer.to_team_id, v_transfer.season_id, 'INVITE_CANCELLED', auth.uid(), v_transfer.player_id, p_transfer_id,
        jsonb_build_object('reason', 'cancelled by captain or admin'));
END;
$function$;

CREATE OR REPLACE FUNCTION public.leave_team(p_season_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_player_id UUID;
    v_team_id UUID;
    v_season RECORD;
    v_count INT;
    v_name TEXT;
BEGIN
    v_player_id := auth.uid();
    IF v_player_id IS NULL THEN RAISE EXCEPTION 'Unauthenticated'; END IF;

    SELECT team_id INTO v_team_id
    FROM team_memberships
    WHERE player_id = v_player_id
      AND season_id = p_season_id
      AND left_at IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Active membership not found for this season.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM user_roles
        WHERE user_id = v_player_id
          AND role = 'CAPTAIN'
          AND team_id = v_team_id
          AND is_active = true
    ) THEN
        RAISE EXCEPTION 'Captains cannot leave the team directly. Contact an Admin.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM transfer_windows
        WHERE season_id = p_season_id 
          AND is_open = true
          AND start_date <= CURRENT_TIMESTAMP
          AND end_date >= CURRENT_TIMESTAMP
    ) THEN
        RAISE EXCEPTION 'Transfer window is closed.';
    END IF;

    SELECT * INTO v_season FROM seasons WHERE id = p_season_id;

    SELECT COUNT(*) INTO v_count
    FROM team_memberships
    WHERE team_id = v_team_id
      AND season_id = p_season_id
      AND left_at IS NULL;

    IF v_count <= v_season.roster_min THEN
        RAISE EXCEPTION 'Cannot leave. Team roster would fall below minimum (%).', v_season.roster_min;
    END IF;

    UPDATE team_memberships
    SET left_at = CURRENT_TIMESTAMP
    WHERE player_id = v_player_id
      AND season_id = p_season_id
      AND team_id = v_team_id
      AND left_at IS NULL;

    SELECT username INTO v_name FROM profiles WHERE id = v_player_id;
    PERFORM public.log_team_event(v_team_id, p_season_id, 'PLAYER_LEFT', v_player_id, v_player_id, NULL, '{}'::jsonb);
    PERFORM public.notify_team_captains(v_team_id, 'SYSTEM_MESSAGE', 'Oyuncu Ayrıldı', COALESCE(v_name, 'Bir oyuncu') || ' takımdan ayrıldı.', 'PLAYER_LEFT', v_player_id, NULL);
END;
$function$;

CREATE OR REPLACE FUNCTION public.kick_player(p_player_id uuid, p_season_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_admin_or_super boolean;
    v_caller_id UUID;
    v_team_id UUID;
    v_season RECORD;
    v_count INT;
    v_name TEXT;
    v_actor_name TEXT;
BEGIN
    v_caller_id := auth.uid();
    IF v_caller_id IS NULL THEN RAISE EXCEPTION 'Unauthenticated'; END IF;

    -- SECURITY HARDENING: Check caller profile status
    IF (SELECT status FROM public.profiles WHERE id = v_caller_id) != 'ACTIVE' THEN
        RAISE EXCEPTION 'Hesabınız aktif olmadığı için bu işlemi yapamazsınız.';
    END IF;

    IF v_caller_id = p_player_id THEN
        RAISE EXCEPTION 'You cannot kick yourself. Use leave_team instead.';
    END IF;

    v_admin_or_super := (has_role('ADMIN') OR has_role('SUPER_ADMIN'));

    SELECT team_id INTO v_team_id
    FROM team_memberships
    WHERE player_id = p_player_id
      AND season_id = p_season_id
      AND left_at IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Target player does not have an active membership in this season.';
    END IF;

    IF NOT v_admin_or_super THEN
        IF NOT EXISTS (
            SELECT 1 FROM user_roles
            WHERE user_id = v_caller_id
              AND role = 'CAPTAIN'
              AND team_id = v_team_id
              AND is_active = true
        ) THEN
            RAISE EXCEPTION 'Only the team captain or an admin can kick this player.';
        END IF;
    END IF;

    IF EXISTS (
        SELECT 1 FROM user_roles
        WHERE user_id = p_player_id
          AND role = 'CAPTAIN'
          AND team_id = v_team_id
          AND is_active = true
    ) THEN
        RAISE EXCEPTION 'Captains cannot be kicked. Contact an Admin.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM transfer_windows
        WHERE season_id = p_season_id 
          AND is_open = true
          AND start_date <= CURRENT_TIMESTAMP
          AND end_date >= CURRENT_TIMESTAMP
    ) THEN
        RAISE EXCEPTION 'Transfer window is closed.';
    END IF;

    SELECT * INTO v_season FROM seasons WHERE id = p_season_id;
    SELECT COUNT(*) INTO v_count
    FROM team_memberships
    WHERE team_id = v_team_id
      AND season_id = p_season_id
      AND left_at IS NULL;

    IF v_count <= v_season.roster_min THEN
        RAISE EXCEPTION 'Cannot kick. Team roster would fall below minimum (%).', v_season.roster_min;
    END IF;

    UPDATE team_memberships
    SET left_at = CURRENT_TIMESTAMP
    WHERE player_id = p_player_id
      AND season_id = p_season_id
      AND team_id = v_team_id
      AND left_at IS NULL;

    SELECT username INTO v_name FROM profiles WHERE id = p_player_id;
    SELECT username INTO v_actor_name FROM profiles WHERE id = v_caller_id;
    PERFORM public.log_team_event(v_team_id, p_season_id, 'PLAYER_KICKED', v_caller_id, p_player_id, NULL,
        jsonb_build_object('by_admin', v_admin_or_super));
    PERFORM public.notify_team_captains(v_team_id, 'TRANSFER_KICKED', 'Oyuncu Çıkarıldı',
        COALESCE(v_name, 'Bir oyuncu') || ', ' || COALESCE(v_actor_name, 'bir yetkili') || ' tarafından takımdan çıkarıldı.',
        'PLAYER', p_player_id, v_caller_id);
END;
$function$;


-- Backfill from the history we already have, so the log is useful immediately. Marked "backfill" in details.
INSERT INTO public.team_events (created_at, team_id, season_id, event_type, actor_id, player_id, transfer_id, details)
SELECT tr.created_at, tr.to_team_id, tr.season_id, 'INVITE_SENT', tr.requested_by, tr.player_id, tr.id,
       jsonb_build_object('quota_exempt', tr.quota_exempt, 'backfill', true)
FROM public.transfers tr;

INSERT INTO public.team_events (created_at, team_id, season_id, event_type, actor_id, player_id, transfer_id, details)
SELECT COALESCE(tr.player_responded_at, tr.effective_at, tr.updated_at), tr.to_team_id, tr.season_id, 'INVITE_ACCEPTED', tr.player_id, tr.player_id, tr.id,
       jsonb_build_object('quota_exempt', tr.quota_exempt, 'backfill', true)
FROM public.transfers tr WHERE tr.status = 'APPROVED';

INSERT INTO public.team_events (created_at, team_id, season_id, event_type, actor_id, player_id, transfer_id, details)
SELECT COALESCE(tr.player_responded_at, tr.updated_at), tr.to_team_id, tr.season_id, 'INVITE_REJECTED', tr.player_id, tr.player_id, tr.id,
       jsonb_build_object('backfill', true)
FROM public.transfers tr WHERE tr.status = 'REJECTED';

INSERT INTO public.team_events (created_at, team_id, season_id, event_type, actor_id, player_id, transfer_id, details)
SELECT COALESCE(tr.updated_at, tr.created_at), tr.to_team_id, tr.season_id, 'INVITE_CANCELLED', NULL, tr.player_id, tr.id,
       jsonb_build_object('backfill', true)
FROM public.transfers tr WHERE tr.status = 'CANCELLED';

INSERT INTO public.team_events (created_at, team_id, season_id, event_type, actor_id, player_id, transfer_id, details)
SELECT m.left_at, m.team_id, m.season_id, 'MEMBERSHIP_ENDED', NULL, m.player_id, NULL,
       jsonb_build_object('backfill', true, 'note', 'left, kicked, moved or removed by an admin; the cause was not recorded')
FROM public.team_memberships m WHERE m.left_at IS NOT NULL;
