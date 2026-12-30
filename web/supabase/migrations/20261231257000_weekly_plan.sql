-- ─────────────────────────────────────────────────────────────────────────────
-- Absolute Weekly Schedule, step L2b (Bathri 2026-12-29; docs/features/17_absolute_weekly_schedule.md, sections 8 and 10).
-- The tables of the fixed week and the four functions of a search. Nothing writes the fixed week yet (step L4) and nobody but
-- the server's key reaches a table. No existing row or value changes. Safe to run more than once.
--   1. seven tables          2. the search: start, task, finish, read
--   3. the refresh counter "weekly_plan"     4. Clear all data and the Force deletes know the tables
--   5. start times may be up to 180 minutes apart (a class may last 180 minutes)
-- Weekdays are those of `availability`: 0 = Monday … 6 = Sunday. The latest bodies in parts 3 to 5 were read from a database
-- with every migration up to 20261231256000; the lines of this file are marked in the comments.
-- ─────────────────────────────────────────────────────────────────────────────

-- ═══ 1. The tables ═══════════════════════════════════════════════════════════════════════════════════════════════════
create table if not exists public.weekly_classes (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null default 'regular' check (kind in ('regular', 'tournament')),
  batch_type  text references public.academy_batch_types (code) on update cascade,
  batch_id    text,                                     -- People → Batches (scheduler.batches, the engine's table: no foreign key)
  source      text not null check (source in ('proposal', 'excel', 'person', 'app')),
  revision    integer not null default 1,
  created_at  timestamptz not null default now(),
  created_by  uuid references public.profiles (id) on delete set null,
  -- one tournament holds students of several types; a regular class has one
  constraint weekly_classes_type_check check ((kind = 'tournament') = (batch_type is null))
);
comment on table public.weekly_classes is 'A class of the fixed week (Absolute Weekly Schedule). When and with whom: weekly_class_terms. Who comes: weekly_times.';

create table if not exists public.weekly_class_terms (
  id          uuid primary key default gen_random_uuid(),
  class_id    uuid not null references public.weekly_classes (id) on delete cascade,
  weekday     smallint not null check (weekday between 0 and 6),
  start_time  time not null,
  minutes     smallint not null check (minutes between 30 and 180),
  coach_id    uuid references public.profiles (id) on delete set null,
  level_from  smallint,
  level_to    smallint,
  valid_from  date not null,
  valid_to    date,
  allowed     jsonb not null default '[]'::jsonb check (jsonb_typeof(allowed) = 'array'),
  created_at  timestamptz not null default now(),
  created_by  uuid references public.profiles (id) on delete set null,
  constraint weekly_class_terms_period_check check (valid_to is null or valid_to >= valid_from - 1),
  constraint weekly_class_terms_level_check check (level_to is null or level_from is null or level_to >= level_from)
);
comment on column public.weekly_class_terms.coach_id is 'Empty: "Coach needed" for a regular class, "chosen for each Sunday" for a tournament.';
comment on column public.weekly_class_terms.valid_to is 'The last day; empty = no end. The day before valid_from = the row never ran (changed on its first day).';
comment on column public.weekly_class_terms.allowed is 'What an Admin let pass with a reason: [{rule, value, reason}].';

create table if not exists public.weekly_times (
  id          uuid primary key default gen_random_uuid(),
  class_id    uuid not null references public.weekly_classes (id) on delete cascade,
  student_id  uuid not null references public.students (id) on delete cascade,
  weeks       smallint not null default 15 check (weeks between 1 and 15),
  valid_from  date not null,
  valid_to    date,
  started_as  text not null check (started_as in ('joined', 'added', 'replaced', 'returned', 'on_again')),
  ended_as    text check (ended_as in ('off', 'paused', 'moved', 'weeks', 'left', 'deleted')),
  previous_id uuid references public.weekly_times (id) on delete set null,
  allowed     jsonb not null default '[]'::jsonb check (jsonb_typeof(allowed) = 'array'),
  created_at  timestamptz not null default now(),
  created_by  uuid references public.profiles (id) on delete set null,
  constraint weekly_times_period_check check (valid_to is null or valid_to >= valid_from - 1),
  constraint weekly_times_end_check check ((valid_to is null) = (ended_as is null))
);
comment on column public.weekly_times.weeks is 'In which weeks of the month: 1st = 1, 2nd = 2, 3rd = 4, 4th = 8, added up. 15 = every week.';

create table if not exists public.weekly_choices (
  id              uuid primary key default gen_random_uuid(),
  class_id        uuid not null references public.weekly_classes (id) on delete cascade,
  class_date      date,
  what            text not null check (what in ('tournament_coach', 'other_date', 'student_date')),
  student_id      uuid references public.students (id) on delete cascade,
  coach_id        uuid references public.profiles (id) on delete set null,
  target_class_id uuid references public.weekly_classes (id) on delete cascade,
  new_date        date,
  new_start       time,
  made_by         text not null check (made_by in ('app', 'person')),
  reason          text not null default '',
  withdrawn_at    timestamptz,
  created_at      timestamptz not null default now(),
  created_by      uuid references public.profiles (id) on delete set null,
  constraint weekly_choices_student_check check ((what = 'student_date') = (student_id is not null)),
  constraint weekly_choices_date_check check ((class_date is not null or what = 'student_date') and (new_date is not null or what = 'tournament_coach'))
);
comment on column public.weekly_choices.class_date is 'The date it stands for; empty when a student gets an extra date that replaces none.';
-- one active choice for each class, date, kind and student (an empty value counts as equal)
create unique index if not exists weekly_choices_active_key on public.weekly_choices
  (class_id, what, coalesce(class_date, new_date), coalesce(student_id, '00000000-0000-0000-0000-000000000000'::uuid)) where withdrawn_at is null;

create table if not exists public.weekly_months (
  month            text primary key check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  written_at       timestamptz,
  written_revision integer,
  report           jsonb,
  tried_at         timestamptz,
  try_state        text check (try_state in ('ok', 'failed')),
  message          text,
  needs_run_since  timestamptz
);
comment on table public.weekly_months is 'A month made from the fixed week. Visible as soon as written_at is there: a later try that failed does not hide it.';

create table if not exists public.weekly_proposals (
  id          uuid primary key default gen_random_uuid(),
  state       text not null default 'running' check (state in ('running', 'ok', 'failed')),
  source      text not null default 'search' check (source in ('search', 'excel')),
  input_hash  text not null,
  task_id     text,
  started_at  timestamptz not null default now(),
  started_by  uuid references public.profiles (id) on delete set null,
  finished_at timestamptz,
  kept        jsonb not null default '[]'::jsonb,
  plan        jsonb,
  questions   jsonb not null default '[]'::jsonb,
  summary     jsonb,
  message     text,
  accepted_at timestamptz,
  constraint weekly_proposals_plan_check check ((state = 'ok') = (plan is not null)),
  constraint weekly_proposals_end_check check ((state = 'running') = (finished_at is null))
);
comment on column public.weekly_proposals.plan is 'Classes, students and coaches by their ids only, never a name (docs/features/17, section 10).';
create unique index if not exists weekly_proposals_one_running on public.weekly_proposals ((true)) where state = 'running';
create index if not exists weekly_proposals_started_idx on public.weekly_proposals (started_at desc);

create table if not exists public.weekly_plan_state (
  id       smallint primary key default 1 check (id = 1),
  mode     text not null default 'proposal' check (mode in ('proposal', 'on')),
  on_from  date,
  revision integer not null default 1,
  constraint weekly_plan_state_on_check check ((mode = 'on') = (on_from is not null))
);
insert into public.weekly_plan_state (id) values (1) on conflict (id) do nothing;

create index if not exists weekly_classes_type_idx on public.weekly_classes (batch_type);
create index if not exists weekly_classes_created_by_idx on public.weekly_classes (created_by);
create index if not exists weekly_class_terms_class_idx on public.weekly_class_terms (class_id, valid_from);
create index if not exists weekly_class_terms_coach_idx on public.weekly_class_terms (coach_id);
create index if not exists weekly_class_terms_created_by_idx on public.weekly_class_terms (created_by);
create index if not exists weekly_times_class_idx on public.weekly_times (class_id, valid_from);
create index if not exists weekly_times_student_idx on public.weekly_times (student_id, valid_from);
create index if not exists weekly_times_previous_idx on public.weekly_times (previous_id);
create index if not exists weekly_times_created_by_idx on public.weekly_times (created_by);
create index if not exists weekly_choices_student_idx on public.weekly_choices (student_id);
create index if not exists weekly_choices_coach_idx on public.weekly_choices (coach_id);
create index if not exists weekly_choices_target_idx on public.weekly_choices (target_class_id);
create index if not exists weekly_choices_created_by_idx on public.weekly_choices (created_by);
create index if not exists weekly_proposals_started_by_idx on public.weekly_proposals (started_by);

-- Row security on, no policy, no grant: only the functions below (and later ones) reach these tables
do $$
declare t text;
begin
  foreach t in array array['weekly_classes', 'weekly_class_terms', 'weekly_times', 'weekly_choices', 'weekly_months', 'weekly_proposals', 'weekly_plan_state'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;

-- ═══ 2. The search ═══════════════════════════════════════════════════════════════════════════════════════════════════
create or replace function app_private.weekly_plan_touch()
returns void language sql security definer set search_path = '' as $$
  update public.live_counters set version = version + 1, changed_at = now() where name = 'weekly_plan'
$$;

/* Starts a search. One at a time (unique index); an automatic one never twice in a row for the same input, in whatever state it ended:
   the page follows the counter, so anything else could go round in a circle. A change that is taken back is a new input: the newest search
   and the newest proposal count, not an older one. A search older than 10 minutes has failed. */
create or replace function public.weekly_plan_search_start(p_actor uuid, p_auto boolean, p_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform public.require_staff_actor(p_actor);
  if coalesce(btrim(p_hash), '') = '' then raise exception 'The search has no input.' using errcode = '22023'; end if;
  update public.weekly_proposals set state = 'failed', finished_at = now(), message = 'The search took too long. Search again.'
  where state = 'running' and started_at < now() - interval '10 minutes';
  if coalesce(p_auto, false) and p_hash in (
      (select p.input_hash from public.weekly_proposals p order by p.started_at desc limit 1),
      (select p.input_hash from public.weekly_proposals p where p.state = 'ok' order by p.started_at desc limit 1)) then
    return jsonb_build_object('ok', false, 'error', 'already_searched');
  end if;
  insert into public.weekly_proposals (input_hash, started_by) values (p_hash, p_actor)
  on conflict do nothing returning id into v_id;
  if v_id is null then
    return jsonb_build_object('ok', false, 'error', 'search_running', 'message', 'A search is already running.');
  end if;
  perform app_private.weekly_plan_touch();
  perform public.write_audit(p_actor, 'weekly_plan.search', 'weekly_proposal', v_id::text,
    jsonb_build_object('module', 'schedule', 'page', 'Absolute Schedule', 'automatic', coalesce(p_auto, false)));
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.weekly_plan_search_task(p_id uuid, p_task text)
returns boolean language sql security definer set search_path = '' as $$
  with u as (update public.weekly_proposals set task_id = p_task where id = p_id and state = 'running' returning 1) select exists (select 1 from u)
$$;

/* Saves the answer once: two pages may bring the same one. The newest ten stay, and an accepted one always. */
create or replace function public.weekly_plan_search_finish(p_id uuid, p_state text, p_plan jsonb, p_summary jsonb, p_message text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if p_state not in ('ok', 'failed') then raise exception 'Unknown state.' using errcode = '22023'; end if;
  update public.weekly_proposals set state = p_state, finished_at = now(), message = nullif(btrim(p_message), ''),
         plan = case when p_state = 'ok' then p_plan end, summary = case when p_state = 'ok' then p_summary end
  where id = p_id and state = 'running';
  if not found then return jsonb_build_object('ok', false, 'error', 'not_running'); end if;
  -- the newest good one stays too, however many failed after it
  delete from public.weekly_proposals p where p.accepted_at is null and p.state <> 'running'
    and p.id not in (select x.id from public.weekly_proposals x order by x.started_at desc limit 10)
    and p.id is distinct from (select x.id from public.weekly_proposals x where x.state = 'ok' order by x.started_at desc limit 1);
  perform app_private.weekly_plan_touch();
  return jsonb_build_object('ok', true);
end $$;

/* What the page needs besides the settings. No contact data. */
create or replace function public.weekly_plan_read(p_actor uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_today date := public.ist_today();
begin
  perform public.require_staff_actor(p_actor);
  return jsonb_build_object(
    'mode', (select mode from public.weekly_plan_state where id = 1),
    'on_from', (select on_from from public.weekly_plan_state where id = 1),
    'revision', (select revision from public.weekly_plan_state where id = 1),
    'proposal', (select jsonb_build_object('id', p.id, 'made_at', p.finished_at, 'input_hash', p.input_hash, 'plan', p.plan, 'summary', p.summary)
                 from public.weekly_proposals p where p.state = 'ok' order by p.started_at desc limit 1),
    'last_search', (select jsonb_build_object('id', p.id, 'state', p.state, 'message', p.message, 'started_at', p.started_at,
                                              'finished_at', p.finished_at, 'input_hash', p.input_hash, 'task_id', p.task_id)
                    from public.weekly_proposals p order by p.started_at desc limit 1),
    'students', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'code', s.student_code, 'name', s.full_name, 'batch_type', s.batch_type,
                          'level', s.level, 'monthly', app_private.monthly_count(s.monthly_classes, s.batch_type), 'start_date', s.start_date,
                          'on_break', public.student_on_break(s.id, v_today)) order by s.full_name, s.id), '[]'::jsonb)
                 from public.students s where s.status = 'current'));
end $$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, n.nspname as sch from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('app_private', 'public') and p.proname like 'weekly\_plan\_%' loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if f.sch = 'public' then execute format('grant execute on function %s to service_role', f.sig); end if;
  end loop;
end $$;

-- ═══ 3. The refresh counter ══════════════════════════════════════════════════════════════════════════════════════════
-- One more counter in the one shared refresh check. A proposal moves only this one, never the engine's data version (the
-- engine would drop all its caches). New line: weekly_plan_version.
insert into public.live_counters (name) values ('weekly_plan') on conflict (name) do nothing;

CREATE OR REPLACE FUNCTION public.live_version()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- Browsers call this directly: only a signed-in, active account gets the counters (the server calls it as the
  -- service role, where auth.uid() is null).
  if auth.uid() is not null and not exists (
       select 1 from public.profiles p where p.id = auth.uid() and p.account_status = 'active') then
    raise exception 'Your account is inactive or has no access.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'schedule_version', (select version from scheduler.data_version where id = 1),
    'config_version', (select version from public.academy_settings where id = 1),
    'accounts_version', (select version from public.live_counters where name = 'accounts'),
    'attendance_version', (select version from public.live_counters where name = 'attendance'),
    'class_logs_version', (select version from public.live_counters where name = 'class_logs'),
    'coach_attendance_version', (select version from public.live_counters where name = 'coach_attendance'),
    'fees_version', (select version from public.live_counters where name = 'fees'),
    'records_version', (select version from public.live_counters where name = 'records'),
    'students_version', (select version from public.live_counters where name = 'students'),
    'sessions_version', (select version from public.live_counters where name = 'sessions'),
    'weekly_plan_version', (select version from public.live_counters where name = 'weekly_plan'),
    'curriculum_version', (select version from public.curriculum_state where id = 1),
    -- both only grow, so their sum moves whenever either gets a line (the engine's own lines included)
    'audit_version', coalesce((select max(id) from public.audit_logs), 0) + coalesce((select max(id) from scheduler.activity_log), 0));
end $function$;
revoke execute on function public.live_version() from public, anon;
grant execute on function public.live_version() to authenticated, service_role;

-- ═══ 4. Clear all data and the Force deletes ═════════════════════════════════════════════════════════════════════════
-- New lines: weekly_choices, weekly_times, weekly_proposals. A coach is no reason to delete a class of the week (see
-- account_purge_one below), only a proposal that names them: it is worked out again.
CREATE OR REPLACE FUNCTION app_private.purge_tables()
 RETURNS TABLE(tbl text, coach_where text)
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  values
    ('public.class_handovers',             'original_coach_id = $2 or cover_coach_id = $2'),
    ('public.coach_breaks',                'coach_id = $2'),
    ('public.coach_month_baselines',       'coach_id = $2'),
    ('public.coach_attendance_records',    'coach_id = $2 or schedule_session_id = any($3)'),
    ('public.attendance_records',          'student_id = any($1) or coach_id = $2 or request_id in (select id from public.attendance_requests where coach_id = $2)'),
    ('public.attendance_request_students', 'student_id = any($1) or request_id in (select id from public.attendance_requests where coach_id = $2)'),
    ('public.attendance_requests',         'coach_id = $2'),
    ('public.absence_cases',               'student_id = any($1)'),
    ('public.compensation_requests',       'student_id = any($1)'),
    ('public.engine_moves',                'student_id = any($1)'),
    ('public.engine_waiting_list',         'student_id = any($1)'),
    ('public.student_action_tickets',      'student_id = any($1)'),
    ('public.student_preference_requests', 'student_id = any($1)'),
    ('public.lifecycle_requests',          'student_id = any($1)'),
    ('public.tournament_students',         'student_id = any($1)'),
    ('public.fide_rating_history',         'student_id = any($1) or profile_id = $2'),
    ('public.tournament_records',          'student_id = any($1)'),
    ('public.fee_payments',                'student_id = any($1)'),
    ('public.fee_plans',                   'student_id = any($1)'),
    ('public.monthly_quotas',              'student_id = any($1)'),
    ('public.student_topic_marks',         'student_id = any($1) or marked_by = $2'),
    ('public.student_break_details',       'student_id = any($1)'),
    ('public.student_code_reissues',       'student_id = any($1)'),
    ('public.student_contacts',            'student_id = any($1)'),
    ('public.student_credits',             'student_id = any($1)'),
    ('public.student_fide_ids',            'student_id = any($1)'),
    ('public.student_level_history',       'student_id = any($1)'),
    ('public.student_time_prefs',          'student_id = any($1)'),
    ('scheduler.student_prefs',            'student_id = any($1)'),
    ('public.class_session_students',      'student_id = any($1) or session_id = any($3)'),
    ('public.class_sessions',              'id = any($3)'),
    ('public.batch_students',              'student_id = any($1) or batch_id in (select id from public.batches where user_id = $2)'),
    ('public.batch_topics',                'batch_id in (select id from public.batches where user_id = $2)'),
    ('public.batches',                     'user_id = $2'),
    ('public.weekly_choices',              'student_id = any($1)'),
    ('public.weekly_times',                'student_id = any($1)'),
    ('public.weekly_proposals',            'exists (select 1 from (select unnest($1) as id union all select $2) x where concat(t.plan, t.kept, t.questions) like ''%'' || x.id::text || ''%'')'),
    ('public.students',                    'id = any($1)'),
    ('public.engine_event_repairs',        'event_id in (select id from public.engine_events where student_id = any($1) or coach_id = $2 or actor_id = $2)'),
    ('public.engine_events',               'student_id = any($1) or coach_id = $2 or actor_id = $2'),
    ('public.attendance_audit',            'student_id = any($1) or actor_id = $2'),
    ('public.fee_audit',                   'student_id = any($1) or actor_id = $2'),
    ('public.security_audit',              'actor_id = $2'),
    ('public.audit_logs',                  'actor_user_id = $2 or target_id = $2::text or target_id = any(select x::text from unnest($1) x)')
$function$;

-- New line: weekly_months, weekly_class_terms, weekly_classes. (weekly_plan_state is one row and is set back, not deleted.)
CREATE OR REPLACE FUNCTION app_private.purge_all_only()
 RETURNS SETOF text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  values ('app_private.family_post_students'), ('app_private.family_posts'), ('app_private.family_notices'),
         ('app_private.family_guardians'), ('app_private.family_children'), ('app_private.families'),
         ('app_private.family_web_deletion_requests'),
         ('public.excel_questions'), ('public.excel_imports'),
         ('public.tournaments'), ('public.schedule_clash_cards'), ('public.change_sets'), ('public.schedule_months'),
         ('public.month_end_progress'), ('public.holidays'), ('public.curriculum_topics'), ('public.curriculum_versions'),
         ('public.weekly_months'), ('public.weekly_class_terms'), ('public.weekly_classes'),
         ('scheduler.schedules'), ('scheduler.exception_records'), ('scheduler.absolute_baselines'),
         ('scheduler.assignments_layer'), ('scheduler.deleted_records'), ('scheduler.engine_shadow_runs'), ('scheduler.batches'),
         ('scheduler.historical_coaches'), ('scheduler.activity_log')
$function$;

-- New: the two updates of the fixed week.
CREATE OR REPLACE FUNCTION app_private.account_purge_one(p_actor uuid, p_target uuid, p_keep_account boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_p public.profiles%rowtype; r record; v_sessions uuid[]; v_none uuid[] := '{}';
  v_snap jsonb := '{}'::jsonb; v_counts jsonb := '{}'::jsonb; v_n bigint; v_months jsonb; v_keys text[]; v_unassigned int;
  v_skip text[] := case when p_keep_account then array['public.audit_logs', 'public.fee_audit', 'public.attendance_audit',
    'public.security_audit', 'public.engine_events', 'public.engine_event_repairs', 'public.fide_rating_history',
    'public.student_topic_marks'] else '{}'::text[] end;
begin
  select * into v_p from public.profiles where id = p_target for update;
  select coalesce(array_agg(id), '{}') into v_sessions from public.class_sessions where coach_id = p_target;
  select coalesce(jsonb_agg(distinct month order by month), '[]') into v_months from public.class_sessions where id = any(v_sessions);
  select count(*) into v_unassigned from public.students where assigned_coach_id = p_target;
  v_keys := app_private.coach_engine_keys(p_target);

  for r in select tbl, coach_where from app_private.purge_tables() where not (tbl = any(v_skip)) loop
    v_snap := v_snap || jsonb_build_object(r.tbl, app_private.purge_rows(r.tbl, r.coach_where, v_none, p_target, v_sessions));
  end loop;
  v_snap := v_snap || jsonb_build_object(
    'public.profiles',             app_private.purge_rows('public.profiles', 'id = $2', null, p_target, null),
    'public.coach_profiles',       app_private.purge_rows('public.coach_profiles', 'user_id = $2', null, p_target, null),
    'public.coach_scheduling',     app_private.purge_rows('public.coach_scheduling', 'profile_id = $2', null, p_target, null),
    'public.coach_level_priority', app_private.purge_rows('public.coach_level_priority', 'profile_id = $2', null, p_target, null),
    'scheduler.coach_rules',       app_private.purge_rows('scheduler.coach_rules', 'profile_id = $2', null, p_target, null),
    'public.staff_contacts',       app_private.purge_rows('public.staff_contacts', 'profile_id = $2', null, p_target, null),
    'public.syllabuses',           app_private.purge_rows('public.syllabuses', 'coach_id = $2', null, p_target, null),
    'public.syllabus_history',     app_private.purge_rows('public.syllabus_history', 'coach_id = $2', null, p_target, null),
    'students_unassigned',         (select coalesce(jsonb_agg(id), '[]') from public.students where assigned_coach_id = p_target));
  insert into app_private.purge_snapshots (kind, actor_id, target_id, label, data)
  values ('account', p_actor, p_target, v_p.full_name || ' (' || v_p.username || ')' || case when p_keep_account then ' — coaching only' else '' end, v_snap);

  for r in select tbl, coach_where from app_private.purge_tables() where not (tbl = any(v_skip)) loop
    execute format('delete from %s t where %s', r.tbl, r.coach_where) using v_none, p_target, v_sessions;
    get diagnostics v_n = row_count;
    if v_n > 0 then v_counts := v_counts || jsonb_build_object(r.tbl, v_n); end if;
  end loop;
  delete from scheduler.coach_rules where profile_id = p_target;
  -- The fixed week keeps the class: it says "Coach needed" (also when the account itself stays)
  update public.weekly_class_terms set coach_id = null where coach_id = p_target;
  update public.weekly_choices set coach_id = null where coach_id = p_target;
  if p_keep_account then
    update public.students set assigned_coach_id = case when assigned_coach_id = p_target then null else assigned_coach_id end,
                               preferred_coach_id = case when preferred_coach_id = p_target then null else preferred_coach_id end
    where assigned_coach_id = p_target or preferred_coach_id = p_target;
    delete from public.syllabus_history where coach_id = p_target;
    delete from public.syllabuses where coach_id = p_target;
    delete from public.coach_level_priority where profile_id = p_target;
    delete from public.coach_scheduling where profile_id = p_target;
    delete from public.coach_profiles where user_id = p_target;
  else
    delete from public.profiles where id = p_target;  -- cascades coach profile, rules, contacts, syllabus; students → no coach
    delete from public.audit_logs a where a.target_id = p_target::text;
  end if;
  perform app_private.remember_purged('coach', v_keys);

  return jsonb_build_object('id', p_target, 'name', v_p.full_name, 'username', v_p.username, 'role', v_p.role,
    'classes', coalesce(array_length(v_sessions, 1), 0), 'students_unassigned', v_unassigned, 'months', v_months,
    'engine_names', to_jsonb(v_keys), 'removed', v_counts);
end $function$;

-- New: weekly_plan_state goes back to "proposal".
CREATE OR REPLACE FUNCTION public.data_clear_all(p_actor uuid, p_pin text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_err jsonb; v_tbl text; v_snap jsonb := '{}'::jsonb; v_counts jsonb := '{}'::jsonb; v_n bigint; v_order text[];
  v_meta text := 'key like ''action\_%'' or key like ''attention\_%'' or key like ''latest\_schedule\_%'''
    || ' or key in (''parsing_errors'', ''last_filename'', ''last_upload_timestamp'', ''demo_seed'')';
begin
  v_err := app_private.force_gate(p_actor, p_pin);
  if v_err is not null then return v_err; end if;
  perform pg_advisory_xact_lock(hashtext('clevermate.purge'));
  select array_agg(tbl) into v_order from (select tbl from app_private.purge_tables() union all select * from app_private.purge_all_only()) x;
  foreach v_tbl in array v_order loop
    v_snap := v_snap || jsonb_build_object(v_tbl, app_private.purge_rows(v_tbl, 'true', null, null, null));
  end loop;
  v_snap := v_snap || jsonb_build_object(
    'scheduler.active_metadata', app_private.purge_rows('scheduler.active_metadata', v_meta, null, null, null),
    'public.curriculum_levels', app_private.purge_rows('public.curriculum_levels', 'true', null, null, null));
  insert into app_private.purge_snapshots (kind, actor_id, label, data) values ('clear_all', p_actor, 'Clear all data', v_snap);

  perform set_config('clevermate.purge', 'on', true);
  update public.holidays set change_set_id = null where change_set_id is not null;
  foreach v_tbl in array v_order loop
    execute format('delete from %s where true', v_tbl);
    get diagnostics v_n = row_count;
    if v_n > 0 then v_counts := v_counts || jsonb_build_object(v_tbl, v_n); end if;
  end loop;
  execute 'delete from scheduler.active_metadata where ' || v_meta;
  -- New: the moment of this clear. A month build that started before it is never saved or recorded afterwards.
  insert into scheduler.active_metadata (key, value)
  values ('data_cleared_at', to_char(clock_timestamp() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))
  on conflict (key) do update set value = excluded.value;
  perform app_private.curriculum_reset();
  update public.weekly_plan_state set mode = 'proposal', on_from = null, revision = revision + 1 where id = 1;
  delete from public.engine_events where true;
  delete from public.audit_logs where true;
  perform set_config('clevermate.purge', 'off', true);

  perform app_private.purge_touch();
  perform public.write_audit(p_actor, 'data.cleared_all', 'database', 'all', jsonb_build_object(
    'module', 'settings', 'page', 'Clear all data', 'removed', v_counts,
    'kept', 'accounts and logins, coach details, availability and rules, academy settings and rules, engine rules, page-lock PINs'));
  return jsonb_build_object('ok', true, 'removed', v_counts,
    'students', coalesce((v_counts ->> 'public.students')::int, 0), 'classes', coalesce((v_counts ->> 'public.class_sessions')::int, 0));
end $function$;

revoke execute on function app_private.purge_tables(), app_private.purge_all_only(), app_private.account_purge_one(uuid, uuid, boolean)
  from public, anon, authenticated;
revoke execute on function public.data_clear_all(uuid, text) from public, anon, authenticated;
grant execute on function public.data_clear_all(uuid, text) to service_role;

-- ═══ 5. Start times up to 180 minutes apart ══════════════════════════════════════════════════════════════════════════
-- A class may last 180 minutes, so classes back to back need the same step (before: 120).
alter table public.academy_settings drop constraint if exists academy_settings_slot_step_minutes_check;
alter table public.academy_settings add constraint academy_settings_slot_step_minutes_check check (slot_step_minutes between 15 and 180);
alter table public.academy_slot_windows drop constraint if exists academy_slot_windows_slot_step_minutes_check;
alter table public.academy_slot_windows add constraint academy_slot_windows_slot_step_minutes_check check (slot_step_minutes between 15 and 180);

CREATE OR REPLACE FUNCTION app_private.cfg_check_basics(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_err jsonb := '{}'::jsonb;
  b     jsonb := p -> 'basics';
begin
  if coalesce((p ->> 'class_minutes')::int, 0) not between 30 and 180 then v_err := v_err || jsonb_build_object('class_minutes', 'A class is 30–180 minutes.'); end if;
  if coalesce((p ->> 'slot_step_minutes')::int, 0) not between 15 and 180 then v_err := v_err || jsonb_build_object('slot_step_minutes', 'Start times are 15–180 minutes apart.'); end if;
  if coalesce(b ->> 'mode', '') not in ('online', 'offline', 'hybrid') then
    v_err := v_err || jsonb_build_object('basics.mode', 'Choose Online, Offline or Hybrid.');
  end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = b ->> 'timezone') then
    v_err := v_err || jsonb_build_object('basics.timezone', 'Choose a time zone from the list.');
  end if;
  if coalesce((b ->> 'week_starts_on')::int, -1) not between 0 and 6 then
    v_err := v_err || jsonb_build_object('basics.week_starts_on', 'Choose the first day of the week.');
  end if;
  if coalesce(b ->> 'level_display', '') not in ('number', 'name') then
    v_err := v_err || jsonb_build_object('basics.level_display', 'Show levels by number or by name.');
  end if;
  if coalesce(b ->> 'template_key', '') !~ '^[a-z0-9_]{1,60}$' then
    v_err := v_err || jsonb_build_object('basics.template_key', 'Unknown template.');
  end if;
  return v_err || app_private.cfg_check_switches(b, 'basics', array['setup_done']);
end $function$;

CREATE OR REPLACE FUNCTION app_private.cfg_check_windows(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_err  jsonb := '{}'::jsonb;
  v_w    jsonb;
  v_x    jsonb;
  v_at   text;
  v_mins int := coalesce((p ->> 'class_minutes')::int, 0);
  v_sun  int4multirange;
  v_t    text;
begin
  if jsonb_typeof(p -> 'windows') is distinct from 'array' then
    return jsonb_build_object('windows', 'The opening windows are missing.');
  end if;
  for v_w in select * from jsonb_array_elements(p -> 'windows') loop
    if coalesce(v_w ->> 'weekday', '') !~ '^[0-6]$' then
      v_err := v_err || jsonb_build_object('windows', 'A window belongs to a weekday.');
      continue;
    end if;
    v_at := 'windows.' || (v_w ->> 'weekday');
    if coalesce(v_w ->> 'name', '') = '' or char_length(v_w ->> 'name') > 40 then
      v_err := v_err || jsonb_build_object(v_at, 'Give every window a name (up to 40 characters).');
    elsif (select count(*) from jsonb_array_elements(p -> 'windows') x where x ->> 'weekday' = v_w ->> 'weekday' and lower(x ->> 'name') = lower(v_w ->> 'name')) > 1 then
      v_err := v_err || jsonb_build_object(v_at, format('Two windows of one day are called %s. Give each its own name.', v_w ->> 'name'));
    elsif not public.academy_time_ok(v_w ->> 'opens') or not public.academy_time_ok(v_w ->> 'closes') or (v_w ->> 'opens')::time >= (v_w ->> 'closes')::time then
      v_err := v_err || jsonb_build_object(v_at, format('%s must open before it closes (HH:MM, 24-hour).', v_w ->> 'name'));
    elsif (v_w ->> 'class_minutes')::int not between 30 and 180 then
      v_err := v_err || jsonb_build_object(v_at, format('%s: a class is 30–180 minutes.', v_w ->> 'name'));
    elsif (v_w ->> 'slot_step_minutes')::int not between 15 and 180 then
      v_err := v_err || jsonb_build_object(v_at, format('%s: start times are 15–180 minutes apart.', v_w ->> 'name'));
    elsif (v_w ->> 'closes')::time - (v_w ->> 'opens')::time < make_interval(mins => greatest(coalesce((v_w ->> 'class_minutes')::int, v_mins), 1)) then
      v_err := v_err || jsonb_build_object(v_at, format('%s must be at least one class long.', v_w ->> 'name'));
    elsif coalesce(v_w ->> 'kind', '') not in ('standard', 'permission_only') then
      v_err := v_err || jsonb_build_object(v_at, format('%s is either for everybody or only for students who ask for it.', v_w ->> 'name'));
    elsif jsonb_typeof(v_w -> 'active') is distinct from 'boolean' then
      v_err := v_err || jsonb_build_object(v_at, format('%s is either in use or not.', v_w ->> 'name'));
    elsif jsonb_typeof(v_w -> 'batch_types') is distinct from 'array' or exists (
      select 1 from jsonb_array_elements_text(v_w -> 'batch_types') b where not (p -> 'batch_types') @> jsonb_build_array(jsonb_build_object('code', b))) then
      v_err := v_err || jsonb_build_object(v_at, format('%s: pick the batch types from the academy''s own.', v_w ->> 'name'));
    elsif jsonb_typeof(v_w -> 'levels') is distinct from 'array' or exists (
      select 1 from jsonb_array_elements(v_w -> 'levels') l where not (p -> 'levels') @> jsonb_build_array(jsonb_build_object('number', l))) then
      v_err := v_err || jsonb_build_object(v_at, format('%s: pick the levels from the academy''s own.', v_w ->> 'name'));
    end if;
  end loop;
  if v_err <> '{}'::jsonb then return v_err; end if;

  if (select max(n) from (select count(*) n from jsonb_array_elements(p -> 'windows') w group by w ->> 'weekday') x) > 12 then
    v_err := v_err || jsonb_build_object('windows', 'A day can have up to 12 windows.');
  end if;
  for v_w, v_x in
    select a.w, b.w from jsonb_array_elements(p -> 'windows') with ordinality a(w, n)
    join jsonb_array_elements(p -> 'windows') with ordinality b(w, n)
      on a.n < b.n and a.w ->> 'weekday' = b.w ->> 'weekday' and a.w -> 'active' = 'true'::jsonb and b.w -> 'active' = 'true'::jsonb
     and a.w ->> 'opens' < b.w ->> 'closes' and b.w ->> 'opens' < a.w ->> 'closes'
  loop
    v_err := v_err || jsonb_build_object('windows.' || (v_w ->> 'weekday'), format('%s (%s–%s) and %s (%s–%s) overlap.',
      v_w ->> 'name', v_w ->> 'opens', v_w ->> 'closes', v_x ->> 'name', v_x ->> 'opens', v_x ->> 'closes'));
    if v_w ->> 'kind' <> v_x ->> 'kind' then
      v_err := v_err || jsonb_build_object('morning', 'The morning window must end before the day''s normal hours start.');
    end if;
  end loop;

  -- A Sunday tournament inside the day's hours, but in a break between two windows (outside the hours: cfg_check_tournaments)
  v_sun := app_private.cfg_open(p -> 'windows', 6, 'standard');
  if not isempty(v_sun) and jsonb_typeof(p #> '{tournaments,sunday_slots}') = 'array' then
    for v_t in select * from jsonb_array_elements_text(p #> '{tournaments,sunday_slots}') loop
      if public.academy_time_ok(v_t)
         and range_merge(v_sun) @> app_private.minutes_range(v_t::time, v_t::time + make_interval(mins => greatest(v_mins, 1)))
         and not v_sun @> app_private.minutes_range(v_t::time, v_t::time + make_interval(mins => greatest(v_mins, 1))) then
        v_err := v_err || jsonb_build_object('tournaments.sunday_slots', format('The %s tournament would run in a break between two windows of Sunday.', v_t));
      end if;
    end loop;
  end if;
  return v_err;
end $function$;
