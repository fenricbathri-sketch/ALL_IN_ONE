-- Clevermate — Class kind: Regular class or Tournament (owner master rule 2026-12-23, docs/features/15_class_kind.md; Q128).
--
--   1. The academy's tournament settings, as a configuration change with history (a new version, its snapshot and one audit
--      row), only where something differs and only for levels that exist:
--        * Levels 3–10 play the Sunday tournaments in pairs: 3 & 4 (group 3), 5 & 6 (group 5), 7 & 8 (group 7), 9 & 10 (group 9);
--        * Levels 1, 2 and any level above 10 play no Sunday tournament (an admin may still place them, with a reason);
--        * no cap on players (tournament_max_size empty = no cap; the column becomes nullable) and no most-a-month limit.
--   2. attendance_quota_rows: a seat in an EXTRA tournament (tournament.extra, set on every tournament an admin makes from
--      now on: by hand or on the Tournaments page) is counted as attended but never uses one of the month's classes, the way
--      a compensation-request class already brings its own allowance (Q94). Tournaments published before this keep counting.
--      Replaces the latest definition, from 20261231244000_own_count_now_and_class_date.sql (live); same signature and
--      columns, only the allowance clause is new.
-- Safe to run more than once. Not applied by this change.
-- Release order: SCHEDULER FIRST, then this migration, then the web app. The engine before class kind reads max_size as
-- int(...) and fails on the empty value this migration writes; the new engine takes both (20 and empty). The web app goes
-- last: its Settings save writes an empty max_size, which needs the nullable column.

alter table public.academy_settings alter column tournament_max_size drop not null;

-- ───────────────────────────── 1. The owner's tournament settings (a change with history) ─────────────────────────────
do $$
declare
  v_before jsonb := public.academy_config_json();
  v_ver    bigint;
  v_levels int := 0;
  v_limits int := 0;
begin
  with want as (
    select l.level_number,
           case when l.level_number between 3 and 10 then 'sunday' else 'none' end as day,
           case when l.level_number between 3 and 10 then (l.level_number - ((l.level_number + 1) % 2))::smallint end as grp
    from public.curriculum_levels l
  ), changed as (
    update public.curriculum_levels l set tournament_day = w.day, tournament_group = w.grp
    from want w
    where w.level_number = l.level_number
      and (l.tournament_day is distinct from w.day or l.tournament_group is distinct from w.grp)
    returning 1
  )
  select count(*) into v_levels from changed;
  update public.academy_settings set tournament_max_size = null, tournaments_per_student_per_month = null
  where id = 1 and (tournament_max_size is not null or tournaments_per_student_per_month is not null);
  get diagnostics v_limits = row_count;
  if v_levels > 0 or v_limits > 0 then
    update public.academy_settings set version = version + 1, updated_at = now() where id = 1 returning version into v_ver;
    if not exists (select 1 from public.academy_config_versions where version = v_ver) then
      insert into public.academy_config_versions (version, config, reason)
      values (v_ver, public.academy_config_json(),
              'Owner decision 2026-12-23 (class kind): Sunday pairs 3&4, 5&6, 7&8, 9&10; Levels 1–2 not eligible; tournaments without limits');
    end if;
    perform public.write_audit(null, 'academy_config.updated', 'academy_config', v_ver::text,
      jsonb_build_object('module', 'academy_config', 'page', 'Settings · Academy Configuration', 'source', 'migration',
                         'reason', 'Owner decision 2026-12-23: class kind (docs/features/15_class_kind.md)',
                         'changes', jsonb_build_object(
                           'levels', jsonb_build_object('from', v_before -> 'levels', 'to', public.academy_config_json() -> 'levels'),
                           'max_size', jsonb_build_object('from', v_before #> '{tournaments,max_size}', 'to', null),
                           'per_student_per_month', jsonb_build_object('from', v_before #> '{tournaments,per_student_per_month}', 'to', null))));
  end if;
end $$;

-- ───────────────────────────── 2. An extra tournament never uses a class of the month ─────────────────────────────
-- Latest body: 20261231244000 (the student's own number in a month without a saved one). New: the extra-tournament seats.
CREATE OR REPLACE FUNCTION public.attendance_quota_rows(p_actor uuid, p_month text, p_student uuid DEFAULT NULL::uuid)
 RETURNS TABLE(student_id uuid, full_name text, level smallint, student_code text, status text, coach_id uuid, coach_name text, quota integer, quota_source text, completed integer, pending integer, remaining integer, percent integer, over_quota boolean, last_class date)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_staff boolean := public.actor_is_staff(p_actor);
  v_ahead boolean := p_month >= to_char(public.att_today(), 'YYYY-MM');
begin
  if public.actor_role(p_actor) is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    raise exception 'Month must be YYYY-MM.' using errcode = '22023';
  end if;
  return query
  with pool as (
    select s.id from public.students s
    where (p_student is null or s.id = p_student)
      and (
        (v_staff and (s.status = 'current'
           or exists (select 1 from public.attendance_records r where r.student_id = s.id and r.month = p_month)
           or exists (select 1 from public.monthly_quotas q where q.student_id = s.id and q.month = p_month)))
        or (not v_staff and (s.assigned_coach_id = p_actor or exists (
             select 1 from public.class_session_students css join public.class_sessions cs on cs.id = css.session_id
             where css.student_id = s.id and cs.coach_id = p_actor and cs.month = p_month)))
      )
  ), agg as (
    select p.id,
      (select count(*)::int from public.attendance_records r where r.student_id = p.id and r.month = p_month and r.status = 'active') done,
      (select count(*)::int from public.attendance_request_students rs join public.attendance_requests rq on rq.id = rs.request_id
        where rs.student_id = p.id and rq.month = p_month and rq.status = 'pending' and rs.decision = 'pending') pend,
      (select max(r.class_date) from public.attendance_records r where r.student_id = p.id and r.status = 'active') last_c,
      -- features/05: a compensation class placed in another month takes one class of allowance with it
      (select count(*)::int from public.absence_cases ac where ac.student_id = p.id and ac.status = 'rescheduled'
        and ac.compensation ->> 'month' = p_month and ac.month <> p_month) moved_in,
      (select count(*)::int from public.absence_cases ac where ac.student_id = p.id and ac.status = 'rescheduled'
        and ac.month = p_month and coalesce(ac.compensation ->> 'month', p_month) <> p_month) moved_out,
      -- Group J (owner Q94): a class given by a compensation request is an explicit extra, never the month's quota — each one
      -- attended brings one class of allowance with it, so "remaining" and "over quota" count the regular classes only
      (select count(*)::int from public.attendance_records r
        join public.class_sessions cs on cs.session_key = r.session_key
        join public.class_session_students css on css.session_id = cs.id and css.student_id = r.student_id
        where r.student_id = p.id and r.month = p_month and r.status = 'active'
          and (css.compensation ->> 'kind' = 'request'
               -- Class kind (owner 2026-12-23, Q128): a seat in an EXTRA tournament (an admin-made one, tournament.extra) is
               -- counted as attended but never uses a class of the month; a seat that is a make-up stays a make-up
               or (cs.kind = 'tournament' and coalesce((cs.tournament ->> 'extra')::boolean, false)
                   and coalesce(css.compensation, '{}'::jsonb) = '{}'::jsonb))) extra
    from pool p
  )
  select s.id, s.full_name, s.level, s.student_code, s.status::text, s.assigned_coach_id, c.full_name,
         q.quota, q.source, a.done, a.pend,
         case when q.quota is null then null else q.quota - a.moved_out + a.moved_in + a.extra - a.done end,
         case when q.quota is null or q.quota - a.moved_out + a.moved_in + a.extra <= 0 then null
              else round(100.0 * a.done / (q.quota - a.moved_out + a.moved_in + a.extra))::int end,
         coalesce(a.done > q.quota - a.moved_out + a.moved_in + a.extra, false), a.last_c
  from agg a
  join public.students s on s.id = a.id
  left join public.profiles c on c.id = s.assigned_coach_id
  -- A month from this one on that was never published has no row yet: the student's own number counts at once (owner 2026-12-21)
  left join lateral (
    select mq.quota, mq.source::text as source from public.monthly_quotas mq where mq.student_id = s.id and mq.month = p_month
    union all
    select public.student_month_share(s.id, p_month, s.monthly_classes), 'own'
    where v_ahead and s.monthly_classes is not null and s.status = 'current'
      and not exists (select 1 from public.monthly_quotas mq where mq.student_id = s.id and mq.month = p_month)
  ) q on true
  order by s.full_name;
end $function$;


revoke execute on function public.attendance_quota_rows(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.attendance_quota_rows(uuid, text, uuid) to service_role;
