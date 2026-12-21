-- A coach's recorded break also stops NEW classes and students with that coach inside the break (owner 2026-12-21,
-- docs/OPEN_QUESTIONS.md 112). The classes the coach already has are not touched: Break handover gives them to other coaches.
-- The engine gets the active breaks beside the holidays, under a key of their own ("coach_breaks"): an engine that does not know
-- the key yet ignores it, so this file and the engine can go live in either order. The break's note never leaves the database.
-- Additive; safe to run more than once.

-- Recording or ending a break: the engine reads its configuration again.
drop trigger if exists bump_data_version on public.coach_breaks;
create trigger bump_data_version after insert or update or delete on public.coach_breaks
  for each statement execute function scheduler.bump_data_version();

-- Latest body: 20261125000000. New: coach_breaks. A coach without scheduling rules has no engine key: the engine does not know them.
create or replace function public.engine_config_json()
returns jsonb language sql stable security definer set search_path = '' as $$
  select public.academy_config_json() || jsonb_build_object(
    'profile', 'clevermate',
    'coordinator_key', (select cs.engine_key from public.coach_scheduling cs, public.academy_settings s
                        where s.id = 1 and cs.profile_id = s.coordinator_profile_id),
    'tournament_excluded_keys', (select coalesce(jsonb_agg(cs.engine_key order by cs.engine_key), '[]'::jsonb) from public.coach_scheduling cs, public.academy_settings s
                                 where s.id = 1 and (cs.profile_id = any(s.tournament_excluded_profile_ids) or cs.tournament_role = 'excluded')),
    'tournament_lowest_keys', (select coalesce(jsonb_agg(cs.engine_key order by cs.engine_key), '[]'::jsonb) from public.coach_scheduling cs, public.academy_settings s
                               where s.id = 1 and (cs.profile_id = any(s.tournament_lowest_profile_ids) or cs.tournament_role = 'last_resort')),
    'tournament_only_keys', (select coalesce(jsonb_agg(cs.engine_key order by cs.engine_key), '[]'::jsonb) from public.coach_scheduling cs
                             where cs.tournament_role = 'tournament_only'),
    -- Group D: the month the engine starts building the Sunday tournaments, and the declared holidays / coach leave
    'tournaments_auto_from', (select s.tournaments_auto_from from public.academy_settings s where s.id = 1),
    'closures', (select coalesce(jsonb_agg(jsonb_build_object(
        'date', to_char(d, 'YYYY-MM-DD'), 'scope', h.scope, 'holiday_id', h.id, 'name', h.name,
        'coaches', (select coalesce(jsonb_agg(cs.engine_key), '[]'::jsonb) from public.coach_scheduling cs where cs.profile_id = any(h.coach_ids)))
        order by d), '[]'::jsonb)
      from public.holidays h, unnest(h.dates) d where h.status = 'applied'),
    'coach_breaks', (select coalesce(jsonb_agg(jsonb_build_object(
        'coach', cs.engine_key, 'from', to_char(b.date_from, 'YYYY-MM-DD'), 'to', to_char(b.date_to, 'YYYY-MM-DD'))
        order by b.date_from, cs.engine_key), '[]'::jsonb)
      from public.coach_breaks b join public.coach_scheduling cs on cs.profile_id = b.coach_id
      where b.status = 'active' and cs.engine_key is not null))
$$;
revoke execute on function public.engine_config_json() from public, anon, authenticated;
grant execute on function public.engine_config_json() to service_role;
