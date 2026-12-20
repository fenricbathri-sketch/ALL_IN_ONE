-- ─────────────────────────────────────────────────────────────────────────────
-- Scheduling fix (SCHEDULING_FIX_PROMPT.md): a coach's band for one level ("Last resort" / "Primary" in
-- Coaches → Coach priority, public.coach_level_priority.tier_override) reaches the engine inside scheduler.coaches.
-- A coach without a level band keeps exactly the same data_json text as before, so no built month turns "Out of date".
-- ─────────────────────────────────────────────────────────────────────────────

-- scheduler.coaches of 20261231200000 with that one change
create or replace view scheduler.coaches as
  select cs.engine_key as coach_name,
         coalesce((select jsonb_agg('Level ' || lp.level order by lp.level) from public.coach_level_priority lp where lp.profile_id = cs.profile_id), '[]'::jsonb)::text
           as levels_handled_json,
         coalesce(cs.monthly_min, 0)::int as monthly_capacity_min,
         coalesce(cs.monthly_max, 100)::int as monthly_capacity_max,
         (jsonb_build_object(
           'coach_name', cs.engine_key,
           'levels_handled', coalesce((select jsonb_agg('Level ' || lp.level order by lp.level) from public.coach_level_priority lp where lp.profile_id = cs.profile_id), '[]'::jsonb),
           'qualified_levels_priority', coalesce((select jsonb_object_agg('Level ' || e.level, e.effective_rank) from public.coach_level_priority_effective e where e.profile_id = cs.profile_id), '{}'::jsonb),
           'default_tier', cs.default_tier,
           'monthly_capacity_min', coalesce(cs.monthly_min, 0), 'monthly_capacity_max', coalesce(cs.monthly_max, 100),
           'mon_max', cs.daily_caps[1], 'tue_max', cs.daily_caps[2], 'wed_max', cs.daily_caps[3], 'thu_max', cs.daily_caps[4],
           'fri_max', cs.daily_caps[5], 'sat_max', cs.daily_caps[6], 'sun_max', cs.daily_caps[7], 'sunday_max_classes', cs.daily_caps[7],
           'availability', public.availability_to_engine(public.availability_merge(cs.general_availability, cs.morning_availability)),
           'general_availability', public.availability_to_engine(cs.general_availability),
           'preferred_availability', public.availability_to_engine(cs.preferred_availability),
           'morning_availability', public.availability_to_engine(cs.morning_availability),
           'preferred_timings', (
             select string_agg((public.weekday_names())[d + 1] || ': ' || coalesce((
                 select string_agg(public.hhmm12(w ->> 0) || ' – ' || public.hhmm12(w ->> 1), ', ' order by w ->> 0)
                 from jsonb_array_elements(coalesce(public.availability_merge(cs.general_availability, cs.morning_availability) -> d::text, '[]'::jsonb)) w),
               'Not available') || ' (max ' || case when jsonb_array_length(coalesce(public.availability_merge(cs.general_availability, cs.morning_availability) -> d::text, '[]'::jsonb)) = 0
                                                    then 0 else cs.daily_caps[d + 1] end || ')', '; ' order by d)
             from generate_series(0, 6) d),
           'sunday_pref', case when jsonb_array_length(coalesce(cs.general_availability -> '6', '[]'::jsonb)) > 0 then 'Available' else 'Not Available' end,
           'aliases', to_jsonb(cs.aliases), 'is_flex', cs.is_flex, 'tournament_role', public.coach_tournament_role_text(cs.tournament_role),
           'special_comments', cs.special_comments, 'is_active', true,
           'clevermate_profile_id', cs.profile_id, 'is_demo', cs.is_demo, 'max_in_a_row', cs.max_in_a_row, 'max_per_week', cs.max_per_week
         )
         -- the coach's own rule for classes at the same time; a coach without one has exactly the same text as before
         || case when cs.parallel_mode = 'academy_default' then '{}'::jsonb
                 else jsonb_strip_nulls(jsonb_build_object('parallel_mode', cs.parallel_mode, 'max_parallel_classes', cs.max_parallel_classes,
                                                           'max_students_at_once', cs.max_students_at_once)) end
         -- a band for one level only (Coaches → Coach priority); a coach without one has exactly the same text as before
         || coalesce((select jsonb_build_object('level_tiers', jsonb_object_agg('Level ' || lp.level, lp.tier_override))
                      from public.coach_level_priority lp
                      where lp.profile_id = cs.profile_id and lp.tier_override is not null
                      having count(*) > 0), '{}'::jsonb))::text as data_json
  from public.coach_scheduling cs
  join public.profiles p on p.id = cs.profile_id
  join public.coach_profiles c on c.user_id = cs.profile_id
  -- "excluded" only keeps a coach out of tournaments; they still teach regular classes.
  where c.coach_status = 'active' and p.account_status = 'active' and not scheduler.legacy_profile()
  union all
  select r.coach_name, r.levels_handled_json, r.monthly_capacity_min, r.monthly_capacity_max, r.data_json
  from scheduler.coach_rules r
  where r.active
    and (scheduler.legacy_profile() or not exists (select 1 from public.coach_scheduling cs
                    where upper(cs.engine_key) = upper(r.coach_name) or upper(r.coach_name) = any(cs.aliases)
                       or (r.profile_id is not null and cs.profile_id = r.profile_id)));
