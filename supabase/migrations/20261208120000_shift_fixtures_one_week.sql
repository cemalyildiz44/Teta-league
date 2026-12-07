-- Season 6 fixture shift: the transfer week (30 Nov) had no matches, so weeks 13-22 move one Monday later.
-- Weeks 13-15: 30 Nov -> 7 Dec, 16-18: 7 Dec -> 14 Dec, 19-20: 14 Dec -> 21 Dec, 21-22: 21 Dec -> 28 Dec.
-- Kick-off times (22:30 / 23:00 / 23:30 TRT) stay the same; TRT has no daylight saving, so +7 days is exact.
-- Only SCHEDULED fixtures are touched (120 = 2 leagues x 10 weeks x 6 matches); played weeks 1-12 are left alone.
-- Matches already reported for weeks 13-15 stay linked to their fixtures through fixture_id.
-- To undo: the same update with interval '-7 days' (a JSON backup of the fixtures was taken before this change).
DO $$
DECLARE
    v_season CONSTANT UUID := '3141fb62-4f9d-4e15-8458-ffe4ca0ef49d';
    v_count INT;
BEGIN
    SELECT count(*) INTO v_count
    FROM public.fixtures
    WHERE season_id = v_season AND week_number >= 13 AND status = 'SCHEDULED';
    IF v_count <> 120 THEN
        RAISE EXCEPTION 'Expected 120 scheduled fixtures from week 13, found % - nothing was changed', v_count;
    END IF;

    IF EXISTS (SELECT 1 FROM public.fixtures WHERE season_id = v_season AND week_number >= 13 AND status <> 'SCHEDULED') THEN
        RAISE EXCEPTION 'A fixture from week 13 on is not SCHEDULED - nothing was changed';
    END IF;

    UPDATE public.fixtures
    SET scheduled_at = scheduled_at + interval '7 days',
        updated_at = now()
    WHERE season_id = v_season AND week_number >= 13 AND status = 'SCHEDULED';
END $$;
