-- Season 6 fixture shift: the 14 Dec matches (weeks 16-18) were not played that Monday, so weeks 16-22 move one Monday later.
-- Weeks 16-18: 14 Dec -> 21 Dec, 19-20: 21 Dec -> 28 Dec, 21-22: 28 Dec -> 4 Jan.
-- Kick-off times (22:30 / 23:00 / 23:30 TRT) stay the same; TRT has no daylight saving, so +7 days is exact.
-- Only SCHEDULED fixtures are touched (84 = 12 per week x 7 weeks). Reports already submitted for weeks 16-17 stay linked through fixture_id.
-- To undo: the same update with interval '-7 days'.
DO $$
DECLARE
    v_season CONSTANT UUID := '3141fb62-4f9d-4e15-8458-ffe4ca0ef49d';
    v_count INT;
BEGIN
    SELECT count(*) INTO v_count
    FROM public.fixtures
    WHERE season_id = v_season AND week_number >= 16 AND status = 'SCHEDULED';
    IF v_count <> 84 THEN
        RAISE EXCEPTION 'Expected 84 scheduled fixtures from week 16, found % - nothing was changed', v_count;
    END IF;

    IF EXISTS (SELECT 1 FROM public.fixtures WHERE season_id = v_season AND week_number >= 16 AND status <> 'SCHEDULED') THEN
        RAISE EXCEPTION 'A fixture from week 16 on is not SCHEDULED - nothing was changed';
    END IF;

    UPDATE public.fixtures
    SET scheduled_at = scheduled_at + interval '7 days',
        updated_at = now()
    WHERE season_id = v_season AND week_number >= 16 AND status = 'SCHEDULED';
END $$;
