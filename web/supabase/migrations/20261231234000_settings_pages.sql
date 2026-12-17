-- ─────────────────────────────────────────────────────────────────────────────
-- Dynamic academy, build step 6: the Settings pages (docs/features/14_dynamic_academy_config.md §2.10).
-- The configuration document carries the engine rules now, so a signed-in browser (a coach's too) no longer asks the database for it:
-- staff pages get it from the server, a coach's page gets it without the engine rules (GET /api/account/availability).
-- Safe to run more than once.
-- ─────────────────────────────────────────────────────────────────────────────
revoke execute on function public.academy_config_json() from public, anon, authenticated;
grant execute on function public.academy_config_json() to service_role;
