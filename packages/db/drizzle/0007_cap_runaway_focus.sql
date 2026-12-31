-- Sessions recorded before the focus cap kept counting through a sleeping laptop, so a single
-- sitting could be logged as eight hours of focus. This corrects the measurements already written
-- into the activity log, then rebuilds the daily rollup from them. It rewrites no end times: a
-- session that someone ended is still recorded as ending when they ended it, and a session still
-- running is left for the server's own clean-up, which ends an abandoned one with a real event.
-- The limits are the defaults the same batch installs, in milliseconds.
WITH spans AS (
	SELECT
		e.session_id AS session_id,
		e.type AS type,
		MAX(
			COALESCE(
				LEAD(e.at) OVER (PARTITION BY e.session_id ORDER BY e.at, e.rowid),
				s.ended_at
			) - e.at,
			0
		) AS span
	FROM `session_events` e
	JOIN `sessions` s ON s.id = e.session_id
),
totals AS (
	SELECT
		session_id,
		COALESCE(SUM(CASE WHEN type IN ('start', 'resume') THEN MIN(span, 3600000) END), 0) AS focus_ms,
		COALESCE(SUM(CASE WHEN type = 'break' THEN MIN(span, 1800000) END), 0) AS break_ms,
		COALESCE(SUM(CASE WHEN type = 'interrupt' THEN MIN(span, 1800000) END), 0) AS interrupted_ms
	FROM spans
	GROUP BY session_id
)
UPDATE `activity_events`
SET
	focus_ms = (SELECT focus_ms FROM totals WHERE totals.session_id = `activity_events`.`session_id`),
	break_ms = (SELECT break_ms FROM totals WHERE totals.session_id = `activity_events`.`session_id`),
	interrupted_ms = (SELECT interrupted_ms FROM totals WHERE totals.session_id = `activity_events`.`session_id`)
WHERE `type` = 'session_ended'
	AND `session_id` IN (SELECT session_id FROM totals);
--> statement-breakpoint
UPDATE `daily_stats`
SET
	focus_ms = COALESCE((
		SELECT SUM(a.focus_ms) FROM `activity_events` a
		WHERE a.workspace_id = `daily_stats`.`workspace_id`
			AND a.day = `daily_stats`.`day`
			AND a.type = 'session_ended'
	), 0),
	break_ms = COALESCE((
		SELECT SUM(a.break_ms) FROM `activity_events` a
		WHERE a.workspace_id = `daily_stats`.`workspace_id`
			AND a.day = `daily_stats`.`day`
			AND a.type = 'session_ended'
	), 0),
	interrupted_ms = COALESCE((
		SELECT SUM(a.interrupted_ms) FROM `activity_events` a
		WHERE a.workspace_id = `daily_stats`.`workspace_id`
			AND a.day = `daily_stats`.`day`
			AND a.type = 'session_ended'
	), 0);
