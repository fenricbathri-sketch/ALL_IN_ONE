-- Excel start, steps 3 and 4 (docs/PLAN_excel_start_2026-12-21.md): one Excel makes the students, the coaches and the month's
-- schedule; what is not clear becomes a question card in the Action Center. Additive; safe to run more than once.
--   * public.excel_imports     one upload: the classes still to be put into the month's schedule (each seat names a person, or the
--                              question that must be answered first). A seat leaves the list only once the engine has it, so a
--                              server that stops half-way loses nothing: "Try again" puts in the rest.
--   * public.excel_questions   "is this the same person?" for one student or coach of an upload.
--   * excel_start_save         people + questions + seats in ONE transaction; p_dry = the same work, rolled back (the check
--                              screen shows exactly what Save will do).
-- Server only: RLS on, nothing granted to browsers. A question holds a date of birth until it is answered, so no function ever
-- returns it to a page: staff see only whether there is one. Coaches never reach any of this.

create table if not exists public.excel_imports (
  id          uuid primary key default gen_random_uuid(),
  month       char(7) check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),          -- null: a file without a Schedule sheet
  file_name   text not null default '' check (char_length(file_name) <= 200),
  seats       jsonb not null default '[]'::jsonb check (jsonb_typeof(seats) = 'array'),
  started     boolean not null default false,                            -- the month's schedule was made from this file
  publish     boolean not null default false,                            -- publish the month once the schedule is in
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create table if not exists public.excel_questions (
  id          uuid primary key default gen_random_uuid(),
  import_id   uuid not null references public.excel_imports(id) on delete cascade,
  kind        text not null check (kind in ('student', 'coach')),
  name        text not null check (char_length(name) between 1 and 120),
  why         text not null default '' check (char_length(why) <= 300),
  person      jsonb not null default '{}'::jsonb,                        -- the row of the file; emptied once answered
  candidates  uuid[] not null default '{}',
  status      text not null default 'open' check (status in ('open', 'same', 'new', 'left_out')),
  answer_id   uuid,
  answered_by uuid references public.profiles(id) on delete set null,
  answered_at timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists excel_questions_open on public.excel_questions (created_at) where status = 'open';
create index if not exists excel_questions_import on public.excel_questions (import_id);
create index if not exists excel_questions_answered_by on public.excel_questions (answered_by);
create index if not exists excel_imports_created_by on public.excel_imports (created_by);
alter table public.excel_imports enable row level security;
alter table public.excel_questions enable row level security;
revoke all on public.excel_imports, public.excel_questions from anon, authenticated;

-- ───────────────────────────── One student, one coach ─────────────────────────────
/* Free times of the file, cut to the academy's opening hours ("4 PM - 8 PM" where it opens at 5 is 5 to 8, not a refusal), windows
   that touch or overlap made one. A day that cannot be read (p_unread) keeps what the app knows.
   {free: null when nothing is left, cut: something was outside the hours, bad: there were free times and none can be used} */
create or replace function app_private.excel_free(p jsonb, p_unread jsonb, p_old jsonb)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_out  jsonb;
  v_cut  boolean;
  v_d    text;
  v_mins int := coalesce((select class_minutes from public.academy_settings where id = 1), 60);
begin
  if p is null or jsonb_typeof(p) <> 'object' or p = '{}'::jsonb then return jsonb_build_object('free', null, 'cut', false, 'bad', false); end if;
  select jsonb_object_agg(d.key, coalesce((
    select jsonb_agg(jsonb_build_array(public.hhmm(time '00:00' + make_interval(mins => lower(x.w))), public.hhmm(time '00:00' + make_interval(mins => upper(x.w)))) order by lower(x.w))
    from (select unnest(range_agg(int4range(y.a, y.b))) w
          from (select extract(epoch from greatest((w ->> 0)::time, h.opens))::int / 60 a, extract(epoch from least((w ->> 1)::time, h.closes))::int / 60 b
                from jsonb_array_elements(d.value) w join public.academy_hours h on h.weekday = d.key::smallint and h.is_open) y
          where y.b > y.a) x
    where upper(x.w) - lower(x.w) >= v_mins), '[]'::jsonb)) into v_out from jsonb_each(p) d;
  select exists (select 1 from jsonb_each(p) d cross join lateral jsonb_array_elements(d.value) w left join public.academy_hours h on h.weekday = d.key::smallint and h.is_open
                 where h.weekday is null or (w ->> 0)::time < h.opens or (w ->> 1)::time > h.closes) into v_cut;
  v_out := public.availability_clean(v_out);
  if public.availability_errors(v_out, false) <> '{}'::jsonb or not exists (select 1 from jsonb_each(v_out) e where e.value <> '[]'::jsonb) then
    return jsonb_build_object('free', null, 'cut', v_cut, 'bad', true);
  end if;
  for v_d in select jsonb_array_elements_text(coalesce(p_unread, '[]'::jsonb)) loop
    v_out := jsonb_set(v_out, array[v_d], coalesce(p_old -> v_d, '[]'::jsonb));
  end loop;
  return jsonb_build_object('free', v_out, 'cut', v_cut, 'bad', false);
exception when invalid_datetime_format or datetime_field_overflow or invalid_text_representation then
  return jsonb_build_object('free', null, 'cut', false, 'bad', true);
end $$;

/* p_id null = a new student. A known student keeps everything the file does not say (an empty box never deletes). */
create or replace function app_private.excel_student(p_actor uuid, p_id uuid, p jsonb, p_month text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_id    uuid := p_id;
  v_s     public.students%rowtype;
  v_lvl   smallint := nullif(p ->> 'level', '')::smallint;
  v_bt    text := public.batch_type_code(p ->> 'batch_type');
  v_mc    smallint := nullif(p ->> 'monthly_classes', '')::smallint;
  v_free  jsonb;
  v_av    jsonb;
  v_old   jsonb;
  v_notes text[] := '{}';
  v_had   boolean;
begin
  select availability into v_old from public.students where id = p_id;
  v_free := app_private.excel_free(p -> 'free', p -> 'free_unread', v_old);
  v_av := nullif(v_free -> 'free', 'null'::jsonb);
  if (v_free ->> 'bad')::boolean then
    v_notes := array_append(v_notes, 'The free times cannot be used (outside the academy''s opening hours, or more than 4 a day), so none are saved. Add them on the student''s page.');
  end if;
  if v_id is null then
    if v_bt is null and nullif(btrim(coalesce(p ->> 'id', '')), '') is null then
      raise exception 'The batch type is missing. Write it, or give the student an ID.' using errcode = '22023';
    end if;
    -- without a level the student waits: the Action Center asks for it (level_unresolved), and the engine places nobody by a guess
    insert into public.students (full_name, student_code, level, level_unresolved, batch_type, monthly_classes, availability, joining_date)
    values (btrim(p ->> 'name'), nullif(btrim(coalesce(p ->> 'id', '')), ''),
            coalesce(v_lvl, (select min(level_number) from public.curriculum_levels where active)), v_lvl is null, v_bt, v_mc, v_av,
            least(public.att_today(), coalesce((p_month || '-01')::date, public.att_today())))
    returning * into v_s;
    v_id := v_s.id;
  else
    update public.students set level = coalesce(v_lvl, level), level_unresolved = level_unresolved and v_lvl is null,
      batch_type = coalesce(v_bt, batch_type), monthly_classes = coalesce(v_mc, monthly_classes), availability = coalesce(v_av, availability)
    where id = v_id and status = 'current' returning * into v_s;
    if not found then
      raise exception 'This student is not a current student any more.' using errcode = '22023';
    end if;
  end if;
  if nullif(p ->> 'dob', '') is not null then
    select true into v_had from public.student_contacts where student_id = v_id;
    insert into public.student_contacts as c (student_id, date_of_birth, updated_by, updated_at) values (v_id, (p ->> 'dob')::date, p_actor, now())
    on conflict (student_id) do update set date_of_birth = excluded.date_of_birth, updated_by = p_actor, updated_at = now() where c.date_of_birth is null;
    if found then
      perform public.write_audit(p_actor, case when v_had then 'contact.updated' else 'contact.created' end, 'student_contact', v_id::text,
        jsonb_build_object('changed_fields', jsonb_build_array('date_of_birth'), 'module', 'contacts', 'page', 'Excel upload'));
    end if;
  end if;
  return jsonb_build_object('id', v_id, 'code', v_s.student_code, 'cut', v_free -> 'cut', 'free_changed', p_id is not null and v_av is not null and v_av is distinct from v_old, 'notes', to_jsonb(v_notes));
end $$;

/* The coach's account exists already (the server makes it; the file never gives a login). Levels are only added. */
create or replace function app_private.excel_coach(p_actor uuid, p_id uuid, p jsonb, p_new boolean)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_free  jsonb;
  v_av    jsonb;
  v_old   jsonb;
  v_key   text := left(btrim(regexp_replace(upper(p ->> 'name'), '[^A-Z0-9 ._-]', '', 'g')), 40);
  v_cs    public.coach_scheduling%rowtype;
  v_lvl   smallint;
  v_added jsonb := '[]'::jsonb;
  v_notes text[] := '{}';
  v_had   boolean;
begin
  select * into v_cs from public.coach_scheduling where profile_id = p_id for update;
  if not found or not public.is_active_coach(p_id) then
    raise exception 'This coach is not an active coach any more.' using errcode = '22023';
  end if;
  v_old := v_cs.general_availability;
  v_free := app_private.excel_free(p -> 'free', p -> 'free_unread', v_old);
  v_av := nullif(v_free -> 'free', 'null'::jsonb);
  if (v_free ->> 'bad')::boolean then
    v_notes := array_append(v_notes, 'The free times cannot be used (outside the academy''s opening hours, or more than 4 a day), so none are saved. Add them on the Coaches page.');
  end if;
  if p_new and v_key ~ '^[A-Z0-9]' and not exists (select 1 from public.coach_scheduling c where c.profile_id <> p_id and (upper(c.engine_key) = v_key or v_key = any(c.aliases))) then
    update public.coach_scheduling set engine_key = v_key where profile_id = p_id;
  end if;
  if v_av is not null and v_av is distinct from v_cs.general_availability then
    update public.coach_scheduling set general_availability = v_av, updated_by = p_actor, updated_at = now() where profile_id = p_id;
    perform public.write_audit(p_actor, 'coach.scheduling_updated', 'profile', p_id::text, jsonb_build_object('module', 'people', 'page', 'Excel upload',
      'changes', jsonb_build_object('general_availability', jsonb_build_object('from', v_cs.general_availability, 'to', v_av))));
  end if;
  update public.profiles set designation = left(btrim(p ->> 'designation'), 80)
  where id = p_id and nullif(btrim(coalesce(designation, '')), '') is null and nullif(btrim(coalesce(p ->> 'designation', '')), '') is not null;
  for v_lvl in select distinct x::smallint from jsonb_array_elements_text(coalesce(p -> 'levels', '[]'::jsonb)) x order by 1 loop
    -- at the end of the level's list: nobody loses their place
    insert into public.coach_level_priority (level, profile_id, rank)
    select v_lvl, p_id, least(100, coalesce(max(rank), 0) + 1) from public.coach_level_priority where level = v_lvl
    on conflict (level, profile_id) do nothing;
    if found then v_added := v_added || to_jsonb(v_lvl); end if;
  end loop;
  if v_added <> '[]'::jsonb then
    perform public.write_audit(p_actor, 'coach.levels_added', 'profile', p_id::text, jsonb_build_object('module', 'people', 'page', 'Excel upload', 'levels', v_added));
  end if;
  if nullif(p ->> 'dob', '') is not null then
    select true into v_had from public.staff_contacts where profile_id = p_id;
    insert into public.staff_contacts as c (profile_id, date_of_birth, updated_by, updated_at) values (p_id, (p ->> 'dob')::date, p_actor, now())
    on conflict (profile_id) do update set date_of_birth = excluded.date_of_birth, updated_by = p_actor, updated_at = now() where c.date_of_birth is null;
    if found then
      perform public.write_audit(p_actor, case when v_had then 'contact.updated' else 'contact.created' end, 'staff_contact', p_id::text,
        jsonb_build_object('changed_fields', jsonb_build_array('date_of_birth'), 'module', 'contacts', 'page', 'Excel upload'));
    end if;
  end if;
  return jsonb_build_object('id', p_id, 'levels_added', v_added, 'cut', v_free -> 'cut', 'free_changed', p_id is not null and v_av is not null and v_av is distinct from v_old, 'notes', to_jsonb(v_notes));
end $$;
revoke execute on function app_private.excel_free(jsonb, jsonb, jsonb), app_private.excel_student(uuid, uuid, jsonb, text), app_private.excel_coach(uuid, uuid, jsonb, boolean) from public, anon, authenticated;

-- ───────────────────────────── The whole file ─────────────────────────────
/* p_plan: {month, file_name, publish, people: [{key, kind, action: 'new'|'same'|'ask'|'left_out', id, person, candidates, why}],
             seats: [{date, start, student: key, coach: key, coach_name}]}. A person that cannot be saved is listed in errors and nothing is saved. */
create or replace function public.excel_start_save(p_actor uuid, p_plan jsonb, p_dry boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_imp   uuid;
  v_month text := nullif(p_plan ->> 'month', '');
  v_x     jsonb;
  v_r     jsonb;
  v_map   jsonb := '{}'::jsonb;        -- key → {"id": …} or {"q": …}
  v_errs  jsonb := '[]'::jsonb;
  v_notes jsonb := '[]'::jsonb;
  v_q     uuid;
  v_out   jsonb;
  v_n     int;
  v_cut   int := 0;
  v_free  text[] := '{}';
  v_old   int;
begin
  perform public.require_staff_actor(p_actor);
  -- one upload at a time: a second Save of the same check must not make its students twice
  perform pg_advisory_xact_lock(hashtext('clevermate.excel_start'));
  if p_plan ? 'students_n' and (p_plan ->> 'students_n')::int <> (select count(*) from public.students) then
    return jsonb_build_object('ok', false, 'error', 'conflict', 'status', 409, 'message', 'The students of the academy changed since the check. Nothing was saved. Choose the file again.');
  end if;
  perform set_config('request.jwt.claim.sub', p_actor::text, true);
  begin
    if v_month is not null then
      -- the file is the month's schedule now: what an earlier upload of this month still waits for must not be added to it later
      with gone as (update public.excel_questions q set status = 'left_out', answered_by = p_actor, answered_at = now(), person = '{}'::jsonb
                    from public.excel_imports i where i.id = q.import_id and i.month = v_month and q.status = 'open' returning 1)
      select count(*) into v_old from gone;
      update public.excel_imports set seats = '[]'::jsonb, updated_at = now() where month = v_month and seats <> '[]'::jsonb;
      if v_old > 0 then
        v_notes := v_notes || jsonb_build_object('text', format('%s open question%s of an earlier upload of this month %s closed; this file replaces it.', v_old, case when v_old = 1 then '' else 's' end, case when v_old = 1 then 'is' else 'are' end));
      end if;
    end if;
    insert into public.excel_imports (id, month, file_name, publish, created_by)
    values (coalesce((p_plan ->> 'import_id')::uuid, gen_random_uuid()), v_month, left(coalesce(p_plan ->> 'file_name', ''), 200), coalesce((p_plan ->> 'publish')::boolean, false), p_actor) returning id into v_imp;
    for v_x in select * from jsonb_array_elements(coalesce(p_plan -> 'people', '[]'::jsonb)) loop
      begin
        if v_x ->> 'action' = 'left_out' then
          continue;
        elsif v_x ->> 'action' = 'ask' then
          insert into public.excel_questions (import_id, kind, name, why, person, candidates)
          values (v_imp, v_x ->> 'kind', left(v_x -> 'person' ->> 'name', 120), left(coalesce(v_x ->> 'why', ''), 300), v_x -> 'person',
                  coalesce((select array_agg(c::uuid) from jsonb_array_elements_text(v_x -> 'candidates') c), '{}')) returning id into v_q;
          v_map := v_map || jsonb_build_object(v_x ->> 'key', jsonb_build_object('q', v_q));
          continue;
        elsif v_x ->> 'kind' = 'student' then
          v_r := app_private.excel_student(p_actor, case when v_x ->> 'action' = 'same' then (v_x ->> 'id')::uuid end, v_x -> 'person', v_month);
        elsif p_dry and v_x ->> 'action' = 'new' then
          -- the account is made at Save; its free times are tried now
          v_r := app_private.excel_free(v_x -> 'person' -> 'free', null, null);
          v_r := jsonb_build_object('id', gen_random_uuid(), 'cut', v_r -> 'cut', 'notes', case when (v_r ->> 'bad')::boolean
            then jsonb_build_array('The free times cannot be used (outside the academy''s opening hours, or more than 4 a day), so none are saved.') else '[]'::jsonb end);
        else
          v_r := app_private.excel_coach(p_actor, (v_x ->> 'id')::uuid, v_x -> 'person', v_x ->> 'action' = 'new');
        end if;
        v_map := v_map || jsonb_build_object(v_x ->> 'key', jsonb_build_object('id', v_r ->> 'id'));
        if v_x ->> 'action' = 'same' and (v_r ->> 'free_changed')::boolean then v_free := array_append(v_free, v_x -> 'person' ->> 'name'); end if;
        v_cut := v_cut + case when v_r ->> 'cut' = 'true' and v_r -> 'notes' = '[]'::jsonb then 1 else 0 end;
        v_notes := v_notes || coalesce((select jsonb_agg(jsonb_build_object('key', v_x ->> 'key', 'name', v_x -> 'person' ->> 'name', 'text', n))
                                        from jsonb_array_elements_text(v_r -> 'notes') n), '[]'::jsonb);
      exception when raise_exception or data_exception or check_violation or unique_violation or foreign_key_violation or insufficient_privilege then
        v_errs := v_errs || jsonb_build_object('key', v_x ->> 'key', 'name', v_x -> 'person' ->> 'name', 'text',
          case when sqlstate = '23505' then 'This ID is already used by another student.'
               when sqlstate = '23514' then 'A detail is not allowed: a name has at most 120 letters, an ID only letters, numbers, space and & _ . -' else sqlerrm end);
      end;
    end loop;
    if cardinality(v_free) > 0 then
      v_notes := v_notes || jsonb_build_object('text', format('The free times in the file replace the ones in the app for: %s%s.', array_to_string(v_free[1:10], ', '),
        case when cardinality(v_free) > 10 then format(' and %s more', cardinality(v_free) - 10) else '' end));
    end if;
    if v_cut > 0 then
      v_notes := v_notes || jsonb_build_object('text', format('Free times of %s %s were cut to the academy''s opening hours.', v_cut, case when v_cut = 1 then 'person' else 'people' end));
    end if;
    update public.excel_imports set seats = coalesce((
      select jsonb_agg(jsonb_build_object('n', s.o, 'date', s.x ->> 'date', 'start', s.x ->> 'start', 'coach_name', s.x ->> 'coach_name',
                                          'student', v_map -> (s.x ->> 'student'), 'coach', v_map -> (s.x ->> 'coach')) order by s.o)
      from jsonb_array_elements(coalesce(p_plan -> 'seats', '[]'::jsonb)) with ordinality s(x, o)
      where v_map ? (s.x ->> 'student') and v_map ? (s.x ->> 'coach')), '[]'::jsonb)
    where id = v_imp returning jsonb_array_length(seats) into v_n;
    v_out := jsonb_build_object('clean', v_errs = '[]'::jsonb, 'import_id', v_imp, 'errors', v_errs, 'notes', v_notes, 'seats', v_n,
      'questions', (select count(*) from public.excel_questions where import_id = v_imp));
    if p_dry or v_errs <> '[]'::jsonb then
      raise exception using errcode = 'ZX001', message = v_out::text;       -- back to before: nothing was saved
    end if;
    perform public.write_audit(p_actor, 'excel_start.saved', 'excel_import', v_imp::text, jsonb_build_object('module', 'schedule', 'page', 'Excel upload',
      'month', v_month, 'file_name', p_plan ->> 'file_name', 'seats', v_n, 'questions', v_out -> 'questions',
      'people', (select jsonb_object_agg(k, n) from (select x ->> 'kind' || '_' || (x ->> 'action') k, count(*) n
                                                     from jsonb_array_elements(coalesce(p_plan -> 'people', '[]'::jsonb)) x group by 1) y)));
  exception when sqlstate 'ZX001' then
    v_out := sqlerrm::jsonb;
  end;
  return v_out;
end $$;

-- ───────────────────────────── The seats that can go into the schedule ─────────────────────────────
create or replace function public.excel_seats_ready(p_actor uuid, p_import uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.excel_imports%rowtype;
begin
  perform public.require_staff_actor(p_actor);
  select * into v from public.excel_imports where id = p_import;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', 'This upload is gone.');
  end if;
  return jsonb_build_object('ok', true, 'month', v.month, 'file_name', v.file_name, 'started', v.started, 'publish', v.publish, 'total', jsonb_array_length(v.seats),
    'seats', coalesce((select jsonb_agg(jsonb_build_object('n', (x ->> 'n')::int, 'date', x ->> 'date', 'start', x ->> 'start', 'coach', cs.engine_key, 'student_id', s.student_code)
                                        order by (x ->> 'n')::int)
                       from jsonb_array_elements(v.seats) x
                       join public.students s on s.id = (x -> 'student' ->> 'id')::uuid and s.status = 'current' and s.student_code is not null
                       join public.coach_scheduling cs on cs.profile_id = (x -> 'coach' ->> 'id')::uuid and public.is_active_coach(cs.profile_id)), '[]'::jsonb));
end $$;

/* The engine has these seats (by number): they leave the list. */
create or replace function public.excel_seats_placed(p_actor uuid, p_import uuid, p_numbers int[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_left int;
begin
  perform public.require_staff_actor(p_actor);
  update public.excel_imports i set started = true, updated_at = now(),
    seats = coalesce((select jsonb_agg(x order by (x ->> 'n')::int) from jsonb_array_elements(i.seats) x where (x ->> 'n')::int <> all(coalesce(p_numbers, '{}'))), '[]'::jsonb)
  where id = p_import returning jsonb_array_length(seats) into v_left;
  return jsonb_build_object('ok', found, 'left', v_left);
end $$;

-- ───────────────────────────── Question cards ─────────────────────────────
/* A person of the academy as the card shows them: no contact data, only whether a date of birth is known. */
create or replace function app_private.excel_who(p_kind text, p_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  select case when p_kind = 'student' then (
    select jsonb_build_object('id', s.id, 'name', s.full_name, 'code', s.student_code, 'levels', jsonb_build_array(s.level), 'batch_type', s.batch_type,
      'left', s.status <> 'current', 'has_dob', exists (select 1 from public.student_contacts c where c.student_id = s.id and c.date_of_birth is not null),
      'classes', (select coalesce(jsonb_agg(y.x), '[]'::jsonb) from (
        select jsonb_build_object('weekday', extract(isodow from cs.class_date)::int - 1, 'start', left(cs.start_time::text, 5), 'coach', p.full_name) x
        from public.class_session_students css join public.class_sessions cs on cs.id = css.session_id left join public.profiles p on p.id = cs.coach_id
        where css.student_id = s.id and cs.status = 'scheduled' and cs.class_date > public.att_today() - 60
        group by extract(isodow from cs.class_date), cs.start_time, p.full_name order by count(*) desc, 1 limit 3) y))
    from public.students s where s.id = p_id)
  else (
    select jsonb_build_object('id', p.id, 'name', p.full_name, 'code', p.username, 'designation', p.designation, 'left', not public.is_active_coach(p.id),
      'levels', (select coalesce(jsonb_agg(l.level order by l.level), '[]'::jsonb) from public.coach_level_priority l where l.profile_id = p.id),
      'has_dob', exists (select 1 from public.staff_contacts c where c.profile_id = p.id and c.date_of_birth is not null), 'classes', '[]'::jsonb)
    from public.profiles p where p.id = p_id) end
$$;

create or replace function public.excel_questions_list(p_actor uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff_actor(p_actor);
  return jsonb_build_object(
    'questions', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'kind', q.kind, 'name', q.name, 'why', q.why, 'month', i.month, 'file_name', i.file_name,
        'person', jsonb_build_object('id', q.person ->> 'id',
          'levels', coalesce(q.person -> 'levels', case when q.person ->> 'level' is null then '[]'::jsonb else jsonb_build_array(q.person -> 'level') end),
          'batch_type', q.person ->> 'batch_type', 'designation', q.person ->> 'designation', 'has_dob', q.person ->> 'dob' is not null,
          'classes', (select coalesce(jsonb_agg(y.x), '[]'::jsonb) from (
             select jsonb_build_object('weekday', extract(isodow from (s ->> 'date')::date)::int - 1, 'start', s ->> 'start', 'coach', s ->> 'coach_name') x
             from jsonb_array_elements(i.seats) s where s -> q.kind ->> 'q' = q.id::text
             group by extract(isodow from (s ->> 'date')::date), s ->> 'start', s ->> 'coach_name' order by count(*) desc, 1 limit 3) y)),
        'seats', (select count(*) from jsonb_array_elements(i.seats) s where s -> q.kind ->> 'q' = q.id::text),
        'candidates', (select coalesce(jsonb_agg(w), '[]'::jsonb) from unnest(q.candidates) c, app_private.excel_who(q.kind, c) w where w is not null))
        order by q.created_at, q.kind, q.name)
      from public.excel_questions q join public.excel_imports i on i.id = q.import_id where q.status = 'open'), '[]'::jsonb),
    -- classes whose people are clear but that did not reach the schedule (the engine was away): "Try again"
    'waiting', coalesce((select jsonb_agg(jsonb_build_object('import_id', i.id, 'month', i.month, 'file_name', i.file_name, 'seats', n.n) order by i.created_at)
      from public.excel_imports i, lateral (select count(*) n from jsonb_array_elements(i.seats) x where x -> 'student' ? 'id' and x -> 'coach' ? 'id'
        and exists (select 1 from public.students s where s.id = (x -> 'student' ->> 'id')::uuid and s.status = 'current')) n
      where i.month is not null and n.n > 0), '[]'::jsonb));
end $$;

create or replace function public.excel_questions_count(p_actor uuid)
returns int language plpgsql stable security definer set search_path = '' as $$
declare v jsonb := public.excel_questions_list(p_actor);
begin
  return jsonb_array_length(v -> 'questions') + jsonb_array_length(v -> 'waiting');
end $$;

/* Answer one card. 'new' for a coach: p_person is the account the server just made. */
create or replace function public.excel_question_answer(p_actor uuid, p_id uuid, p_answer text, p_person uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_q  public.excel_questions%rowtype;
  v_i  public.excel_imports%rowtype;
  v_r  jsonb := '{}'::jsonb;
  v_id uuid;
begin
  perform public.require_staff_actor(p_actor);
  perform set_config('request.jwt.claim.sub', p_actor::text, true);
  select * into v_q from public.excel_questions where id = p_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', 'That card is gone.');
  end if;
  select * into v_i from public.excel_imports where id = v_q.import_id for update;
  select * into v_q from public.excel_questions where id = p_id for update;
  if v_q.status <> 'open' then
    return jsonb_build_object('ok', false, 'error', 'conflict', 'status', 409, 'message', 'This card was already answered.');
  end if;
  if p_answer not in ('same', 'new', 'left_out') or (p_answer = 'same' and (p_person is null or p_person <> all(v_q.candidates)))
     or (p_answer = 'new' and v_q.kind = 'coach' and p_person is null) then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 422, 'message', 'Choose who this is.');
  end if;
  if p_answer = 'same' and exists (select 1 from public.excel_questions x where x.import_id = v_i.id and x.answer_id = p_person) then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 422, 'message', 'Another row of this file is already this person.');
  end if;
  begin
    if p_answer <> 'left_out' then
      if v_q.kind = 'student' then
        v_r := app_private.excel_student(p_actor, case when p_answer = 'same' then p_person end, v_q.person, v_i.month);
      else
        v_r := app_private.excel_coach(p_actor, p_person, v_q.person, p_answer = 'new');
      end if;
      v_id := (v_r ->> 'id')::uuid;
    end if;
  exception when raise_exception or data_exception or check_violation or unique_violation or foreign_key_violation or insufficient_privilege then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 422, 'message',
      case when sqlstate = '23505' then 'This ID is already used by another student.' else sqlerrm end);
  end;
  update public.excel_questions set status = p_answer, answer_id = v_id, answered_by = p_actor, answered_at = now(), person = '{}'::jsonb where id = p_id;
  update public.excel_imports set updated_at = now(), seats = coalesce((
    select jsonb_agg(case when x -> v_q.kind ->> 'q' = p_id::text then jsonb_set(x, array[v_q.kind], jsonb_build_object('id', v_id)) else x end order by (x ->> 'n')::int)
    from jsonb_array_elements(v_i.seats) x where p_answer <> 'left_out' or x -> v_q.kind ->> 'q' is distinct from p_id::text), '[]'::jsonb)
  where id = v_i.id;
  perform public.write_audit(p_actor, 'excel_start.question_answered', 'excel_question', p_id::text, jsonb_build_object('module', 'action_center',
    'page', 'Schedule · Action Center', 'kind', v_q.kind, 'name', v_q.name, 'answer', p_answer, 'person_id', v_id, 'month', v_i.month));
  return jsonb_build_object('ok', true, 'import_id', v_i.id, 'month', v_i.month, 'person_id', v_id, 'notes', coalesce(v_r -> 'notes', '[]'::jsonb));
end $$;

/* The upload is given up: what is still open or waiting goes, people and classes already saved stay. */
create or replace function public.excel_import_close(p_actor uuid, p_import uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  perform public.require_staff_actor(p_actor);
  update public.excel_imports set seats = '[]'::jsonb, updated_at = now() where id = p_import returning 1 into v_n;
  if v_n is null then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', 'This upload is gone.');
  end if;
  update public.excel_questions set status = 'left_out', answered_by = p_actor, answered_at = now(), person = '{}'::jsonb where import_id = p_import and status = 'open';
  perform public.write_audit(p_actor, 'excel_start.closed', 'excel_import', p_import::text, jsonb_build_object('module', 'action_center', 'page', 'Schedule · Action Center'));
  return jsonb_build_object('ok', true);
end $$;

/* A person deleted for good leaves nothing here: their questions, their place on open cards and their waiting classes go. */
create or replace function app_private.excel_person_gone()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.excel_questions where answer_id = old.id;
  update public.excel_questions set candidates = array_remove(candidates, old.id) where old.id = any(candidates);
  update public.excel_imports i set seats = coalesce((select jsonb_agg(x order by (x ->> 'n')::int) from jsonb_array_elements(i.seats) x
      where x -> 'student' ->> 'id' is distinct from old.id::text and x -> 'coach' ->> 'id' is distinct from old.id::text), '[]'::jsonb)
  where i.seats::text like '%' || old.id::text || '%';
  return null;
end $$;
revoke execute on function app_private.excel_person_gone() from public, anon, authenticated;
drop trigger if exists excel_student_gone on public.students;
create trigger excel_student_gone after delete on public.students for each row execute function app_private.excel_person_gone();
drop trigger if exists excel_coach_gone on public.profiles;
create trigger excel_coach_gone after delete on public.profiles for each row execute function app_private.excel_person_gone();

-- What the server compares a file with. Dates of birth go to the server only, never into an answer to the browser.
create or replace function public.excel_people(p_actor uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff_actor(p_actor);
  return jsonb_build_object(
    'hours', coalesce((select jsonb_agg(jsonb_build_object('weekday', h.weekday, 'opens', public.hhmm(h.opens), 'closes', public.hhmm(h.closes))) from public.academy_hours h where h.is_open), '[]'::jsonb),
    'students', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.full_name, 'code', s.student_code, 'old_codes', to_jsonb(s.previous_codes), 'level', s.level,
        'level_unresolved', s.level_unresolved, 'batch_type', s.batch_type, 'monthly_classes', s.monthly_classes, 'left', s.status <> 'current', 'dob', c.date_of_birth::text) order by s.full_name, s.id)
      from public.students s left join public.student_contacts c on c.student_id = s.id), '[]'::jsonb),
    'coaches', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'keys', to_jsonb(array_prepend(cs.engine_key, cs.aliases)), 'left', not public.is_active_coach(p.id),
        'levels', (select coalesce(jsonb_agg(l.level), '[]'::jsonb) from public.coach_level_priority l where l.profile_id = p.id), 'dob', c.date_of_birth::text) order by p.full_name, p.id)
      from public.coach_scheduling cs join public.profiles p on p.id = cs.profile_id left join public.staff_contacts c on c.profile_id = p.id), '[]'::jsonb));
end $$;

/* The same view of a few people for the check screen's questions. */
create or replace function public.excel_people_details(p_actor uuid, p_kind text, p_ids uuid[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff_actor(p_actor);
  return coalesce((select jsonb_agg(w) from unnest(p_ids) i, app_private.excel_who(p_kind, i) w where w is not null), '[]'::jsonb);
end $$;

do $$ declare f text; begin
  foreach f in array array['public.excel_start_save(uuid, jsonb, boolean)', 'public.excel_seats_ready(uuid, uuid)', 'public.excel_seats_placed(uuid, uuid, int[])',
    'public.excel_questions_list(uuid)', 'public.excel_questions_count(uuid)', 'public.excel_question_answer(uuid, uuid, text, uuid)',
    'public.excel_import_close(uuid, uuid)', 'public.excel_people(uuid)', 'public.excel_people_details(uuid, text, uuid[])'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
revoke execute on function app_private.excel_who(text, uuid) from public, anon, authenticated;

-- Clear all empties the uploads too (latest body: 20261227000000).
create or replace function app_private.purge_all_only()
returns setof text language sql immutable set search_path = '' as $$
  values ('public.excel_questions'), ('public.excel_imports'),
         ('public.tournaments'), ('public.schedule_clash_cards'), ('public.change_sets'), ('public.schedule_months'),
         ('public.month_end_progress'), ('public.holidays'), ('public.curriculum_topics'), ('public.curriculum_versions'),
         ('scheduler.schedules'), ('scheduler.exception_records'), ('scheduler.absolute_baselines'),
         ('scheduler.assignments_layer'), ('scheduler.deleted_records'), ('scheduler.engine_shadow_runs'), ('scheduler.batches'),
         ('scheduler.historical_coaches'), ('scheduler.activity_log')
$$;
