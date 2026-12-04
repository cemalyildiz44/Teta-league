-- Player activity log for admins: changes to a player's profile (username, name, avatar, bio, positions, platform,
-- EA ID, social links, account status), recorded from now on by a trigger on profiles.
-- Social posts, comments, likes, team transfers, tournament applications, achievements and admin actions already live
-- in their own tables; the admin page merges them with this log, so nothing else is copied here.
-- Only admins can read it; nothing can write to it except the trigger below.

CREATE TABLE IF NOT EXISTS public.player_events (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    player_id   UUID NOT NULL,
    event_type  TEXT NOT NULL CHECK (event_type IN (
        'REGISTERED', 'USERNAME_CHANGED', 'NAME_CHANGED', 'AVATAR_CHANGED', 'BIO_CHANGED', 'POSITION_CHANGED',
        'PLATFORM_CHANGED', 'EA_ID_CHANGED', 'SOCIAL_LINKS_CHANGED', 'STATUS_CHANGED', 'ACCOUNT_ACTIVE_CHANGED')),
    actor_id    UUID,
    details     JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS idx_player_events_player ON public.player_events (player_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_player_events_recent ON public.player_events (created_at DESC);
ALTER TABLE public.player_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins read player events" ON public.player_events;
CREATE POLICY "Admins read player events" ON public.player_events FOR SELECT TO authenticated
USING (has_role('ADMIN'::user_role_enum) OR has_role('SUPER_ADMIN'::user_role_enum));

REVOKE ALL ON public.player_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.player_events TO authenticated;

CREATE OR REPLACE FUNCTION public.log_profile_changes() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
    v_actor UUID := auth.uid();
BEGIN
    IF NEW.username IS DISTINCT FROM OLD.username THEN
        INSERT INTO public.player_events (player_id, event_type, actor_id, details)
        VALUES (NEW.id, 'USERNAME_CHANGED', v_actor, jsonb_build_object('old', OLD.username, 'new', NEW.username));
    END IF;
    IF NEW.full_name IS DISTINCT FROM OLD.full_name THEN
        INSERT INTO public.player_events (player_id, event_type, actor_id, details)
        VALUES (NEW.id, 'NAME_CHANGED', v_actor, jsonb_build_object('old', OLD.full_name, 'new', NEW.full_name));
    END IF;
    IF NEW.avatar_url IS DISTINCT FROM OLD.avatar_url THEN
        INSERT INTO public.player_events (player_id, event_type, actor_id, details)
        VALUES (NEW.id, 'AVATAR_CHANGED', v_actor, jsonb_build_object('old', OLD.avatar_url, 'new', NEW.avatar_url));
    END IF;
    IF NEW.bio IS DISTINCT FROM OLD.bio THEN
        INSERT INTO public.player_events (player_id, event_type, actor_id, details)
        VALUES (NEW.id, 'BIO_CHANGED', v_actor, jsonb_build_object('old', left(OLD.bio, 200), 'new', left(NEW.bio, 200)));
    END IF;
    IF NEW.primary_position IS DISTINCT FROM OLD.primary_position OR NEW.alternative_positions IS DISTINCT FROM OLD.alternative_positions THEN
        INSERT INTO public.player_events (player_id, event_type, actor_id, details)
        VALUES (NEW.id, 'POSITION_CHANGED', v_actor, jsonb_build_object(
            'old', OLD.primary_position, 'new', NEW.primary_position,
            'old_alt', to_jsonb(OLD.alternative_positions), 'new_alt', to_jsonb(NEW.alternative_positions)));
    END IF;
    IF NEW.platform IS DISTINCT FROM OLD.platform THEN
        INSERT INTO public.player_events (player_id, event_type, actor_id, details)
        VALUES (NEW.id, 'PLATFORM_CHANGED', v_actor, jsonb_build_object('old', OLD.platform, 'new', NEW.platform));
    END IF;
    IF NEW.current_ea_player_id IS DISTINCT FROM OLD.current_ea_player_id THEN
        INSERT INTO public.player_events (player_id, event_type, actor_id, details)
        VALUES (NEW.id, 'EA_ID_CHANGED', v_actor, jsonb_build_object('old', OLD.current_ea_player_id, 'new', NEW.current_ea_player_id));
    END IF;
    IF NEW.social_links IS DISTINCT FROM OLD.social_links OR NEW.discord_url IS DISTINCT FROM OLD.discord_url OR NEW.instagram_url IS DISTINCT FROM OLD.instagram_url THEN
        INSERT INTO public.player_events (player_id, event_type, actor_id, details)
        VALUES (NEW.id, 'SOCIAL_LINKS_CHANGED', v_actor, jsonb_build_object(
            'old', jsonb_build_object('discord', OLD.discord_url, 'instagram', OLD.instagram_url, 'links', OLD.social_links),
            'new', jsonb_build_object('discord', NEW.discord_url, 'instagram', NEW.instagram_url, 'links', NEW.social_links)));
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status THEN
        INSERT INTO public.player_events (player_id, event_type, actor_id, details)
        VALUES (NEW.id, 'STATUS_CHANGED', v_actor, jsonb_build_object('old', OLD.status, 'new', NEW.status));
    END IF;
    IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
        INSERT INTO public.player_events (player_id, event_type, actor_id, details)
        VALUES (NEW.id, 'ACCOUNT_ACTIVE_CHANGED', v_actor, jsonb_build_object('old', OLD.is_active, 'new', NEW.is_active));
    END IF;
    RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.log_profile_changes() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_log_profile_changes ON public.profiles;
CREATE TRIGGER trg_log_profile_changes AFTER UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.log_profile_changes();

-- Backfill what the database already knows: sign-up dates and the EA ID history (each row replaced the one before it).
INSERT INTO public.player_events (created_at, player_id, event_type, actor_id, details)
SELECT p.created_at, p.id, 'REGISTERED', NULL, jsonb_build_object('backfill', true)
FROM public.profiles p;

INSERT INTO public.player_events (created_at, player_id, event_type, actor_id, details)
SELECT h.valid_from, h.player_id, 'EA_ID_CHANGED', NULL,
       jsonb_build_object('old', h.previous_id, 'new', h.ea_player_id, 'backfill', true)
FROM (
    SELECT player_id, ea_player_id, valid_from, LAG(ea_player_id) OVER (PARTITION BY player_id ORDER BY valid_from) AS previous_id
    FROM public.player_ea_id_history
) h;
