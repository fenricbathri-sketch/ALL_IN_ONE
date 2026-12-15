-- Build schedule said "No master students or batches exist in Master Data Hub" although Clevermate had current students
-- and batches (owner 2026-12-15). Cause: scheduler.active_metadata['master_cleared'] = 'true', left by the engine's own
-- Clear all (POST /api/master/clear-all, blocked in the proxy since 2026-12-04). The engine treated that flag as "the
-- academy is empty" and never read the students. Only the engine's own single-record saves removed it; Clevermate writes
-- students and batches through its own tables, so the flag stayed forever.
--
-- Clevermate's Clear all (public.data_clear_all) never sets this flag; it stamps 'data_cleared_at' instead. The engine
-- (scheduler/app/main.py) now loads data that exists whatever the flag says. This removes the stale row so the engine
-- already running sees the students at once (the row's trigger bumps scheduler.data_version). Idempotent.

delete from scheduler.active_metadata where key = 'master_cleared';
