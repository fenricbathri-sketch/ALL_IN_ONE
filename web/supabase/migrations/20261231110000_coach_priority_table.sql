-- Part B2 §5 (MASTER_ENGINEERING_PROMPT; plan docs/fixes/PLAN_MASTER_2026-12-13.md Phase 8): the Coach Priority Table.
-- Additive and safe to run more than once. NOT APPLIED until the owner says so.
--   * public.coach_scheduling.default_tier        PRIMARY | NORMAL | LAST_RESORT (default NORMAL) — the coach's band
--   * public.coach_level_priority.tier_override   the band for one level only (null = the coach's default)
--   * public.coach_level_priority_effective       the order the engine uses: tier band first, then the Admin's rank
--     (K2 tier before K3 rank of the one coach ranking, so every engine placer honours tiers without reading them)
--   * public.coach_priority_op                    move / add / remove / tier — one level, one transaction, row-locked,
--     contiguous ranks 1..n, audited (who, when, level, before → after). Remove never touches a class: it returns the
--     coach's future classes of that level, which the engine then flags COACH_NOT_QUALIFIED in the Action Center.
--   * public.coach_default_tier_set               a coach's band, audited
--   * scheduler.coaches                           the view of 20261218000000 with the effective rank and default_tier
--   * public.coach_depart                         a coach leaves: off every list, coaching inactive, departed_at, audited

alter table public.coach_scheduling add column if not exists default_tier text not null default 'NORMAL'
  check (default_tier in ('PRIMARY', 'NORMAL', 'LAST_RESORT'));
alter table public.coach_level_priority add column if not exists tier_override text
  check (tier_override is null or tier_override in ('PRIMARY', 'NORMAL', 'LAST_RESORT'));

create or replace function public.coach_tier_order(p_tier text) returns smallint
language sql immutable set search_path = '' as $$
  select case p_tier when 'PRIMARY' then 0 when 'LAST_RESORT' then 2 else 1 end::smallint
$$;

create or replace view public.coach_level_priority_effective as
  select lp.level, lp.profile_id, lp.rank, lp.tier_override, cs.default_tier,
         coalesce(lp.tier_override, cs.default_tier, 'NORMAL') as effective_tier,
         row_number() over (partition by lp.level
                            order by public.coach_tier_order(coalesce(lp.tier_override, cs.default_tier, 'NORMAL')), lp.rank)::smallint
           as effective_rank
  from public.coach_level_priority lp
  left join public.coach_scheduling cs on cs.profile_id = lp.profile_id;
revoke all on public.coach_level_priority_effective from public, anon, authenticated;
grant select on public.coach_level_priority_effective to service_role;

/* One operation on one level's list. Returns {ok, changed, level, list: [{profile_id, name, rank, tier}], flagged: [...]}. */
create or replace function public.coach_priority_op(p_actor uuid, p_level smallint, p_op text, p_profile uuid,
                                                    p_position int default null, p_tier text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_old uuid[];
  v_new uuid[];
  v_n int;
  v_pos int;
  v_tier_before text;
  v_flagged jsonb := '[]'::jsonb;
  v_name text;
  v_keep jsonb;
begin
  perform public.require_staff_actor(p_actor);
  if p_op not in ('move', 'add', 'remove', 'tier') then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 422, 'message', 'Unknown operation.');
  end if;
  if not exists (select 1 from public.curriculum_levels where level_number = p_level) then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', 'Unknown level.');
  end if;
  select full_name into v_name from public.profiles where id = p_profile;
  if v_name is null then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', 'Unknown coach.');
  end if;
  -- one writer per level at a time (an empty list has no rows to lock)
  perform pg_advisory_xact_lock(hashtext('coach_level_priority'), p_level);
  perform 1 from public.coach_level_priority where level = p_level for update;
  select coalesce(array_agg(profile_id order by rank), '{}') into v_old from public.coach_level_priority where level = p_level;
  v_n := cardinality(v_old);
  v_pos := array_position(v_old, p_profile);

  if p_op = 'add' then
    if v_pos is not null then
      return jsonb_build_object('ok', false, 'error', 'duplicate', 'status', 409, 'message', v_name || ' is already listed for Level ' || p_level || '.');
    end if;
    if not exists (select 1 from public.coach_scheduling where profile_id = p_profile) then
      return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 422, 'message', 'Only coach accounts can teach a level.');
    end if;
    if exists (select 1 from public.academy_settings where coordinator_profile_id = p_profile) then
      return jsonb_build_object('ok', false, 'error', 'coordinator', 'status', 422,
        'message', v_name || ' is the coordinator (tournaments only) and cannot be listed for a level.');
    end if;
    if exists (select 1 from public.coach_scheduling where profile_id = p_profile and tournament_role = 'tournament_only') then
      return jsonb_build_object('ok', false, 'error', 'tournament_only', 'status', 422,
        'message', v_name || ' runs tournaments only and cannot be listed for a level.');
    end if;
    if not exists (select 1 from public.profiles p join public.coach_profiles c on c.user_id = p.id
                   where p.id = p_profile and p.account_status = 'active' and c.coach_status = 'active') then
      return jsonb_build_object('ok', false, 'error', 'inactive', 'status', 422,
        'message', v_name || ' is not an active coach. Activate the coach first.');
    end if;
    v_pos := least(greatest(coalesce(p_position, v_n + 1), 1), v_n + 1);
    v_new := v_old[1:v_pos - 1] || p_profile || v_old[v_pos:v_n];
  elsif v_pos is null then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', v_name || ' is not listed for Level ' || p_level || '.');
  elsif p_op = 'move' then
    if p_position is null then
      return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 422, 'message', 'Give the new place (1 = first).');
    end if;
    v_new := array_remove(v_old, p_profile);
    v_new := v_new[1:least(greatest(p_position, 1), v_n) - 1] || p_profile || v_new[least(greatest(p_position, 1), v_n):v_n];
  elsif p_op = 'remove' then
    v_new := array_remove(v_old, p_profile);
    -- never touch a class: list the coach's future classes of this level for review
    select coalesce(jsonb_agg(jsonb_build_object('session_id', s.id, 'date', s.class_date, 'start_time', to_char(s.start_time, 'HH24:MI'),
                                                 'batch', s.batch_label, 'issue', 'COACH_NOT_QUALIFIED') order by s.class_date, s.start_time), '[]'::jsonb)
      into v_flagged
    from public.class_sessions s
    where s.coach_id = p_profile and s.level = p_level and s.status = 'scheduled' and s.kind = 'regular'
      and s.class_date >= public.ist_today();
  else -- tier
    if p_tier is not null and p_tier not in ('PRIMARY', 'NORMAL', 'LAST_RESORT') then
      return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 422, 'message', 'Tier must be PRIMARY, NORMAL or LAST_RESORT.');
    end if;
    select tier_override into v_tier_before from public.coach_level_priority where level = p_level and profile_id = p_profile;
    if v_tier_before is not distinct from p_tier then
      return jsonb_build_object('ok', true, 'changed', false, 'level', p_level);
    end if;
    update public.coach_level_priority set tier_override = p_tier where level = p_level and profile_id = p_profile;
    perform public.write_audit(p_actor, 'coach.level_priority_op', 'curriculum_level', p_level::text,
      jsonb_build_object('module', 'people', 'page', 'Coaches', 'op', 'tier', 'level', p_level, 'coach', v_name,
                         'from', coalesce(v_tier_before, 'default'), 'to', coalesce(p_tier, 'default')));
    return jsonb_build_object('ok', true, 'changed', true, 'level', p_level);
  end if;

  if v_new = v_old then
    return jsonb_build_object('ok', true, 'changed', false, 'level', p_level, 'flagged', v_flagged);
  end if;
  -- contiguous ranks 1..n; a remaining coach keeps their tier override
  select coalesce(jsonb_object_agg(profile_id::text, tier_override), '{}'::jsonb) into v_keep
  from public.coach_level_priority where level = p_level;
  delete from public.coach_level_priority where level = p_level;
  insert into public.coach_level_priority (level, profile_id, rank, tier_override)
  select p_level, x, o::smallint, v_keep ->> x::text
  from unnest(v_new) with ordinality t(x, o);
  perform public.write_audit(p_actor, 'coach.level_priority_op', 'curriculum_level', p_level::text,
    jsonb_build_object('module', 'people', 'page', 'Coaches', 'op', p_op, 'level', p_level, 'coach', v_name,
      'from', (select coalesce(jsonb_agg(p.full_name order by u.o), '[]'::jsonb) from unnest(v_old) with ordinality u(id, o) join public.profiles p on p.id = u.id),
      'to', (select coalesce(jsonb_agg(p.full_name order by u.o), '[]'::jsonb) from unnest(v_new) with ordinality u(id, o) join public.profiles p on p.id = u.id),
      'flagged_classes', jsonb_array_length(v_flagged)));
  return jsonb_build_object('ok', true, 'changed', true, 'level', p_level, 'flagged', v_flagged);
end $$;

create or replace function public.coach_default_tier_set(p_actor uuid, p_profile uuid, p_tier text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_before text;
begin
  perform public.require_staff_actor(p_actor);
  if p_tier not in ('PRIMARY', 'NORMAL', 'LAST_RESORT') then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 422, 'message', 'Tier must be PRIMARY, NORMAL or LAST_RESORT.');
  end if;
  select default_tier into v_before from public.coach_scheduling where profile_id = p_profile for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', 'This account has no coach scheduling record.');
  end if;
  if v_before = p_tier then return jsonb_build_object('ok', true, 'changed', false); end if;
  update public.coach_scheduling set default_tier = p_tier where profile_id = p_profile;
  perform public.write_audit(p_actor, 'coach.default_tier_saved', 'profile', p_profile::text,
    jsonb_build_object('module', 'people', 'page', 'Coaches', 'changes', jsonb_build_object('default_tier', jsonb_build_object('from', v_before, 'to', p_tier))));
  return jsonb_build_object('ok', true, 'changed', true);
end $$;

revoke execute on function public.coach_priority_op(uuid, smallint, text, uuid, int, text), public.coach_default_tier_set(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.coach_priority_op(uuid, smallint, text, uuid, int, text), public.coach_default_tier_set(uuid, uuid, text)
  to service_role;

-- The engine reads the effective order (tier band, then rank) — scheduler.coaches of 20261218000000 with that one change
create or replace view scheduler.coaches as
  select cs.engine_key as coach_name,
         coalesce((select jsonb_agg('Level ' || lp.level order by lp.level) from public.coach_level_priority lp where lp.profile_id = cs.profile_id), '[]'::jsonb)::text
           as levels_handled_json,
         coalesce(cs.monthly_min, 0)::int as monthly_capacity_min,
         coalesce(cs.monthly_max, 100)::int as monthly_capacity_max,
         jsonb_build_object(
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
         )::text as data_json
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

-- ─────────────────────────── Coach departure (Part B2 §5) ───────────────────────────
-- A coach who leaves the academy: off every level list (ranks stay 1..n), coaching set inactive, the time stamped,
-- history kept (classes, attendance, audit). Their future classes are returned and the engine's Action Center flags them
-- COACH_INACTIVE with suggested coaches. The sign-in is not changed (Accounts deactivates it). DEPARTED is "inactive +
-- departed_at": account_status is shared by every account, so it gets no new value. Turning coaching back on clears it.
alter table public.coach_scheduling add column if not exists departed_at timestamptz;

create or replace function public.coach_depart(p_actor uuid, p_profile uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
  v_status text;
  v_departed timestamptz;
  v_levels smallint[];
  v_lvl smallint;
  v_future jsonb;
begin
  perform public.require_staff_actor(p_actor);
  if p_actor = p_profile then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 422, 'message', 'You cannot mark yourself as departed.');
  end if;
  select p.full_name, c.coach_status::text, cs.departed_at into v_name, v_status, v_departed
  from public.profiles p
  join public.coach_profiles c on c.user_id = p.id
  join public.coach_scheduling cs on cs.profile_id = p.id
  where p.id = p_profile
  for update of c, cs;
  if v_name is null then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', 'This account is not a coach.');
  end if;
  select coalesce(array_agg(level order by level), '{}') into v_levels from public.coach_level_priority where profile_id = p_profile;
  if v_departed is not null and v_status <> 'active' and cardinality(v_levels) = 0 then
    return jsonb_build_object('ok', true, 'changed', false, 'levels', '[]'::jsonb, 'flagged', '[]'::jsonb);
  end if;

  -- every affected level: the same per-level lock as coach_priority_op (ascending, so two writers never deadlock)
  foreach v_lvl in array v_levels loop
    perform pg_advisory_xact_lock(hashtext('coach_level_priority'), v_lvl);
  end loop;
  perform 1 from public.coach_level_priority where level = any(v_levels) for update;
  delete from public.coach_level_priority where profile_id = p_profile;
  update public.coach_level_priority lp set rank = n.rn
  from (select level, profile_id, row_number() over (partition by level order by rank)::smallint as rn
        from public.coach_level_priority where level = any(v_levels)) n
  where lp.level = n.level and lp.profile_id = n.profile_id and lp.rank <> n.rn;

  update public.coach_profiles set coach_status = 'inactive' where user_id = p_profile and coach_status <> 'inactive';
  update public.coach_scheduling set departed_at = coalesce(departed_at, now()) where profile_id = p_profile;

  select coalesce(jsonb_agg(jsonb_build_object('session_id', s.id, 'date', s.class_date, 'start_time', to_char(s.start_time, 'HH24:MI'),
                                               'batch', s.batch_label, 'issue', 'COACH_INACTIVE') order by s.class_date, s.start_time), '[]'::jsonb)
    into v_future
  from public.class_sessions s
  where s.coach_id = p_profile and s.status = 'scheduled' and s.class_date >= public.ist_today();

  perform public.write_audit(p_actor, 'coach.departed', 'profile', p_profile::text,
    jsonb_build_object('module', 'people', 'page', 'Coaches', 'coach', v_name,
      'levels_removed', to_jsonb(v_levels), 'future_classes', jsonb_array_length(v_future),
      'reason', nullif(btrim(coalesce(p_reason, '')), '')));
  return jsonb_build_object('ok', true, 'changed', true, 'levels', to_jsonb(v_levels), 'flagged', v_future);
end $$;
revoke execute on function public.coach_depart(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.coach_depart(uuid, uuid, text) to service_role;

-- Coaching turned back on (Accounts → + Coach): the coach is no longer "departed" (levels are added again by hand).
create or replace function public.coach_clear_departed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.coach_status = 'active' and old.coach_status is distinct from 'active' then
    update public.coach_scheduling set departed_at = null where profile_id = new.user_id and departed_at is not null;
  end if;
  return new;
end $$;
drop trigger if exists coach_clear_departed on public.coach_profiles;
create trigger coach_clear_departed after update of coach_status on public.coach_profiles
  for each row execute function public.coach_clear_departed();
