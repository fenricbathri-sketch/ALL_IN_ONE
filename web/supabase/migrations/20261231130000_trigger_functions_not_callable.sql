-- Security sweep 2026-12-14 (Supabase advisor 0028 / 0029): public.coach_clear_departed() is a SECURITY DEFINER trigger
-- function (migration 20261231110000) that kept the default EXECUTE grant, so signed-out and signed-in browser roles could
-- see it at /rest/v1/rpc/coach_clear_departed. Postgres refuses to run a trigger function outside its trigger, so it was
-- not usable, but it must not be exposed: every other trigger function here revokes EXECUTE the same way.
-- Triggers keep firing: EXECUTE on a trigger function is checked when the trigger is created, not when it fires
-- (scripts/db/coachPriority.test.ts proves "coaching back on clears departed" still works).
-- Guarded from now on by the integrity check definer_trigger_callable (scripts/integrity/checks.ts).
revoke execute on function public.coach_clear_departed() from public, anon, authenticated;
grant execute on function public.coach_clear_departed() to service_role;
