-- Family app (Bathri 2026-12-28, first built for the Multi-Branch product): the student / parent mobile app reads its own
-- children's academic data from this portal, through /api/family/v1 (docs/features/16_family_app.md).
--
-- What a family sees, and only that (CLAUDE.md rule 5, the coach-safe profile and less): its own linked children's schedule,
-- attendance (the portal's own rule: student_month_json), class-log homework, syllabus progress (syllabus_json), outside
-- tournament results, academy holidays, and the academy's public info. Never fees, staff names other than a coach's first
-- name, internal class notes, achievement evidence, other students, or another family.
--
-- Shape:
--   app_private.family_*      the family tables. In app_private: no browser and no server-key table access reaches them; only
--                             the functions below.
--   public.family_*(p_access) what the app calls, through the server's secret key only. The first argument is the HMAC of the
--                             app's access token (the server keeps the pepper; the database never sees a token). Each call
--                             checks session → family → child (another family's child is "not found"), then builds the answer
--                             from allowed fields only. One call per app request.
--   public.family_sign_in_* / family_session_* / family_sign_out*   sign-in with the family code (+ e-mail OTP), rotating
--                             refresh tokens with reuse detection.
--   public.family_staff_*(p_actor, …)  Admin + Super Admin (never a coach): families, children, codes, the app's settings.
--                             Guardian phones / e-mails are contact data: the server keeps these routes behind the Contacts
--                             page lock. Every change writes an audit row in the same transaction.
--   app_private.family_on_*   triggers that write the families' alerts. With the app off (the default) they write nothing.
-- Safe to run more than once. Nothing here changes an existing table or function.

-- ═══ 1. Tables ═══════════════════════════════════════════════════════════════════════════════════════════════════════
create table if not exists app_private.family_app_settings (
  academy_id     uuid primary key references public.academies(id) on delete cascade,
  enabled        boolean not null default false,
  -- when_email: an OTP to the family's sign-in e-mail when it has one, else the family code alone; off: the code alone
  otp_mode       text not null default 'when_email' check (otp_mode in ('when_email', 'off')),
  consent_version text not null default '2026-12' check (consent_version ~ '^[A-Za-z0-9._-]{1,20}$'),
  consent_text   text check (consent_text is null or char_length(consent_text) between 20 and 2000),
  city           text check (city is null or char_length(city) <= 80),
  quote_text     text check (quote_text is null or char_length(quote_text) <= 200),
  quote_author   text check (quote_author is null or char_length(quote_author) <= 80),
  links          jsonb not null default '{}'::jsonb check (jsonb_typeof(links) = 'object'),
  theme          jsonb not null default '{}'::jsonb check (jsonb_typeof(theme) = 'object'),
  code_days      smallint not null default 30 check (code_days between 1 and 365),
  code_max_uses  smallint not null default 10 check (code_max_uses between 1 and 100),
  updated_by     uuid references public.profiles(id) on delete set null,
  updated_at     timestamptz not null default now()
);

create table if not exists app_private.families (
  id              uuid primary key default gen_random_uuid(),
  academy_id      uuid not null references public.academies(id) on delete cascade,
  display_name    text not null check (char_length(btrim(display_name)) between 1 and 80),
  signin_email    text check (signin_email is null or (char_length(signin_email) <= 254 and signin_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  status          text not null default 'active' check (status in ('active', 'disabled')),
  disabled_reason text check (disabled_reason is null or char_length(disabled_reason) <= 300),
  created_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists families_academy_idx on app_private.families (academy_id);

-- The app's child_id is this row's id: never the student's own id, so nothing internal reaches the phone, and an
-- unlinked child is simply "not found".
create table if not exists app_private.family_children (
  id         uuid primary key default gen_random_uuid(),
  family_id  uuid not null references app_private.families(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  linked_by  uuid references public.profiles(id) on delete set null,
  linked_at  timestamptz not null default now(),
  unique (family_id, student_id)
);
create index if not exists family_children_student_idx on app_private.family_children (student_id);

-- The family's own contacts, shown to the family on each child's profile (Guardians).
create table if not exists app_private.family_guardians (
  id        uuid primary key default gen_random_uuid(),
  family_id uuid not null references app_private.families(id) on delete cascade,
  relation  text not null check (char_length(btrim(relation)) between 1 and 40),
  name      text not null check (char_length(btrim(name)) between 1 and 80),
  phone     text check (phone is null or phone ~ '^\+?[0-9 ()-]{6,20}$'),
  email     text check (email is null or (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  position  smallint not null default 1
);
create index if not exists family_guardians_family_idx on app_private.family_guardians (family_id);

-- Family codes: shown once to staff when issued, kept only as the server's HMAC; hint = the last 4 characters.
create table if not exists app_private.family_codes (
  id         uuid primary key default gen_random_uuid(),
  family_id  uuid not null references app_private.families(id) on delete cascade,
  code_hash  text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  hint       text not null check (hint ~ '^[A-Z2-9]{4}$'),
  status     text not null default 'active' check (status in ('active', 'revoked')),
  expires_at timestamptz not null,
  max_uses   smallint not null,
  uses       smallint not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references public.profiles(id) on delete set null
);
create index if not exists family_codes_family_idx on app_private.family_codes (family_id);

create table if not exists app_private.family_challenges (
  id         uuid primary key,
  family_id  uuid not null references app_private.families(id) on delete cascade,
  code_id    uuid not null references app_private.family_codes(id) on delete cascade,
  otp_hash   text not null check (otp_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  attempts   smallint not null default 0,
  used_at    timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists family_challenges_code_idx on app_private.family_challenges (code_id, created_at);

create table if not exists app_private.family_sessions (
  id                 uuid primary key default gen_random_uuid(),
  family_id          uuid not null references app_private.families(id) on delete cascade,
  access_hash        text not null unique check (access_hash ~ '^[0-9a-f]{64}$'),
  access_expires_at  timestamptz not null,
  refresh_hash       text not null unique check (refresh_hash ~ '^[0-9a-f]{64}$'),
  refresh_prev_hash  text,
  rotated_at         timestamptz,
  refresh_expires_at timestamptz not null,
  platform           text check (platform is null or platform in ('android', 'ios', 'web')),
  app_version        text check (app_version is null or char_length(app_version) <= 20),
  created_at         timestamptz not null default now(),
  last_seen_at       timestamptz not null default now(),
  revoked_at         timestamptz,
  revoked_reason     text
);
create index if not exists family_sessions_family_idx on app_private.family_sessions (family_id);
create index if not exists family_sessions_prev_idx on app_private.family_sessions (refresh_prev_hash) where refresh_prev_hash is not null;

create table if not exists app_private.family_devices (
  session_id uuid primary key references app_private.family_sessions(id) on delete cascade,
  family_id  uuid not null references app_private.families(id) on delete cascade,
  platform   text not null check (platform in ('android', 'ios', 'web')),
  push_token text check (push_token is null or char_length(push_token) between 20 and 4096),
  enabled    boolean not null default false,
  updated_at timestamptz not null default now()
);
create index if not exists family_devices_family_idx on app_private.family_devices (family_id);

create table if not exists app_private.family_consents (
  family_id   uuid not null references app_private.families(id) on delete cascade,
  version     text not null,
  accepted_at timestamptz not null default now(),
  session_id  uuid,
  primary key (family_id, version)
);

create table if not exists app_private.family_deletion_requests (
  id         uuid primary key default gen_random_uuid(),
  family_id  uuid not null references app_private.families(id) on delete cascade,
  reason     text check (reason is null or char_length(reason) <= 500),
  status     text not null default 'open' check (status in ('open', 'done', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  due_at     timestamptz,   -- the day the family is deleted by itself, unless staff complete or cancel the request first
  handled_by uuid references public.profiles(id) on delete set null,
  handled_at timestamptz,
  handled_note text check (handled_note is null or char_length(handled_note) <= 300)
);

-- Failed sign-in attempts (no code, no OTP stored): the throttle below. Rows older than a day are removed on the way.
create table if not exists app_private.family_signin_failures (
  at      timestamptz not null default now(),
  ip_hash text,
  kind    text not null check (kind in ('code', 'otp'))
);
create index if not exists family_signin_failures_at_idx on app_private.family_signin_failures (at);
create index if not exists family_signin_failures_ip_idx on app_private.family_signin_failures (ip_hash, at);

create table if not exists app_private.family_alerts (
  id         uuid primary key default gen_random_uuid(),
  family_id  uuid not null references app_private.families(id) on delete cascade,
  child_id   uuid references app_private.family_children(id) on delete cascade,   -- null: for the whole family
  type       text not null check (type in ('highlight', 'class_approved', 'homework', 'syllabus', 'holiday', 'tournament', 'notice_update', 'general')),
  title      text not null check (char_length(title) between 1 and 120),
  body       text not null check (char_length(body) <= 500),
  screen     text not null check (screen in ('home', 'homework', 'calendar', 'achievements', 'events', 'notices', 'academy')),
  target_id  text check (target_id is null or char_length(target_id) <= 100),
  dedupe_key text not null check (char_length(dedupe_key) between 1 and 200),   -- one alert per family and event
  created_at timestamptz not null default now(),
  read_at    timestamptz,
  unique (family_id, dedupe_key)
);
create index if not exists family_alerts_family_idx on app_private.family_alerts (family_id, created_at desc, id desc);
create index if not exists family_alerts_child_idx on app_private.family_alerts (child_id) where child_id is not null;

create table if not exists app_private.family_push_outbox (
  id         bigint generated always as identity primary key,
  alert_id   uuid not null unique references app_private.family_alerts(id) on delete cascade,
  attempts   smallint not null default 0,
  next_at    timestamptz not null default now(),
  sent_at    timestamptz,   -- also set when the worker gives up (attempts ≥ 5) or there is nobody to send to
  last_error text check (last_error is null or char_length(last_error) <= 300),
  retry_tokens text[],      -- the phones still to try; null: all of the family's
  created_at timestamptz not null default now()
);
create index if not exists family_push_outbox_due_idx on app_private.family_push_outbox (next_at) where sent_at is null;

create table if not exists app_private.family_notices (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references app_private.families(id) on delete cascade,
  child_id    uuid not null references app_private.family_children(id) on delete cascade,
  student_id  uuid not null references public.students(id) on delete cascade,
  kind        text not null check (kind in ('single_day', 'short_break')),
  from_date   date not null,
  to_date     date not null,
  note        text not null check (char_length(btrim(note)) between 1 and 240),
  status      text not null default 'sent' check (status in ('sent', 'seen', 'accepted', 'declined')),
  staff_reply text check (staff_reply is null or char_length(staff_reply) <= 300),
  idem_key    text not null check (idem_key ~ '^[A-Za-z0-9._:-]{8,100}$'),
  created_at  timestamptz not null default now(),
  handled_by  uuid references public.profiles(id) on delete set null,
  handled_at  timestamptz,
  check (to_date >= from_date),
  check (kind = 'short_break' or to_date = from_date),
  unique (family_id, idem_key)
);
create index if not exists family_notices_created_idx on app_private.family_notices (created_at desc);
create index if not exists family_notices_child_idx on app_private.family_notices (child_id, created_at desc);

-- A deletion request from the web form (no app, maybe no code any more): only a request for the academy's Super Admin
-- to check, never a deletion by itself. What the person typed, nothing looked up: the form never tells whether a family
-- exists.
create table if not exists app_private.family_web_deletion_requests (
  id             uuid primary key default gen_random_uuid(),
  academy_id     uuid not null references public.academies(id) on delete cascade,
  requester_name text not null check (char_length(btrim(requester_name)) between 1 and 80),
  student_name   text check (student_name is null or char_length(student_name) <= 80),
  contact        text not null check (char_length(btrim(contact)) between 3 and 120),
  message        text check (message is null or char_length(message) <= 500),
  status         text not null default 'open' check (status in ('open', 'done', 'rejected')),
  ip_hash        text check (ip_hash is null or ip_hash ~ '^[0-9a-f]{32}$'),
  created_at     timestamptz not null default now(),
  handled_by     uuid references public.profiles(id) on delete set null,
  handled_at     timestamptz,
  handled_note   text check (handled_note is null or char_length(handled_note) <= 300)
);
create index if not exists family_web_deletion_academy_idx on app_private.family_web_deletion_requests (academy_id, created_at desc);

-- ═══ 2. Small helpers (app_private: no caller but the functions below) ═══════════════════════════════════════════════
create or replace function app_private.family_err(p_status int, p_code text, p_message text, p_details jsonb default null)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('ok', false, 'status', p_status, 'error', p_code, 'message', p_message)
         || case when p_details is null then '{}'::jsonb else jsonb_build_object('details', p_details) end
$$;

create or replace function app_private.family_first_name(p text)
returns text language sql immutable set search_path = '' as $$
  select coalesce(nullif(split_part(regexp_replace(btrim(coalesce(p, '')), '\s+', ' ', 'g'), ' ', 1), ''), '')
$$;

create or replace function app_private.family_ordinal(n int)
returns text language sql immutable set search_path = '' as $$
  select case when n is null then null
              when n % 100 between 11 and 13 then n || 'th'
              when n % 10 = 1 then n || 'st' when n % 10 = 2 then n || 'nd' when n % 10 = 3 then n || 'rd'
              else n || 'th' end
$$;

-- The letters in front of every family code ("CLEV-XXXX-XXXX"). The mobile app finds this portal's server by them, so they
-- are fixed here and not a setting: changing them stops every code handed out. Another product's app codes use other letters.
create or replace function public.family_code_prefix()
returns text language sql immutable set search_path = '' as $$ select 'CLEV' $$;

create or replace function app_private.family_uuid(p text)
returns uuid language plpgsql immutable set search_path = '' as $$
begin
  return p::uuid;
exception when others then
  return null;
end $$;

/* The academy's name as the family sees it (Settings → Academy). The app also shows it where it names a branch. */
create or replace function app_private.family_academy_name()
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select nullif(btrim(s.academy_name), '') from public.app_settings s where s.id = 1),
                  (select a.name from public.academies a where a.id = public.default_academy()), 'Clevermate')
$$;

-- A batch type's display name ("Group", "Individual", …) from the academy's own standard; the code itself otherwise.
create or replace function app_private.family_batch_type(p_code text)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select t.name from public.academy_batch_types t
                    where t.code = p_code or t.engine_code = p_code or p_code = any (coalesce(t.aliases, '{}'))
                    order by (t.code = p_code) desc limit 1),
                  case p_code when 'G' then 'Group' when 'I' then 'Individual' when 'L' then 'Squad' when 'S' then 'Squad' end,
                  nullif(p_code, ''), 'Class')
$$;

create or replace function app_private.family_class_minutes(p_code text)
returns int language sql stable security definer set search_path = '' as $$
  select coalesce((select t.class_minutes::int from public.academy_batch_types t where t.code = p_code or t.engine_code = p_code limit 1),
                  (select s.class_minutes::int from public.academy_settings s where s.id = 1),
                  60)
$$;

-- in_person / online, from the academy's teaching mode (Settings → Academy: online / offline / hybrid).
create or replace function app_private.family_mode()
returns text language sql stable security definer set search_path = '' as $$
  select case when (select s.mode from public.academy_settings s where s.id = 1) = 'online'
              then 'online' else 'in_person' end
$$;

create or replace function app_private.family_level_name(p_level smallint)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select nullif(btrim(l.name), '') from public.curriculum_levels l where l.level_number = p_level),
                  case when p_level is null then 'Level —' else 'Level ' || p_level end)
$$;

-- One class as the app's ClassSlot. end_time may be missing on a published class: start + the batch type's length.
create or replace function app_private.family_slot(p_date date, p_start time, p_end time, p_label text, p_type text,
                                                   p_coach text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'date', to_char(p_date, 'YYYY-MM-DD'),
    'start_time', to_char(p_start, 'HH24:MI'),
    'end_time', to_char(coalesce(p_end, p_start + make_interval(mins => app_private.family_class_minutes(p_type))), 'HH24:MI'),
    'batch_name', coalesce(nullif(btrim(p_label), ''), app_private.family_batch_type(p_type)),
    'batch_type', app_private.family_batch_type(p_type),
    'coach_first_name', app_private.family_first_name(p_coach),
    'branch_name', app_private.family_academy_name(),
    'mode', app_private.family_mode())
$$;

-- Now in the academy's time zone, ISO 8601 with its offset ("2026-12-24T17:05:00+05:30").
create or replace function app_private.family_now_iso()
returns text language sql stable security definer set search_path = '' as $$
  with z as (select now() at time zone public.academy_tz() as l, (now() at time zone public.academy_tz()) - (now() at time zone 'UTC') as o)
  select to_char(l, 'YYYY-MM-DD"T"HH24:MI:SS') || case when o < interval '0' then '-' else '+' end
         || to_char(abs(extract(epoch from o))::int / 3600, 'FM00') || ':' || to_char((abs(extract(epoch from o))::int % 3600) / 60, 'FM00')
  from z
$$;

-- ═══ 3. The signed-in family, and its child ══════════════════════════════════════════════════════════════════════════
/* Session → family → academy, or the error the app acts on: 401 session_expired (it refreshes once, then signs out),
   403 family_disabled (it signs out with the message). */
create or replace function app_private.family_ctx(p_access text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v record;
begin
  if p_access is null or p_access !~ '^[0-9a-f]{64}$' then
    return app_private.family_err(401, 'session_expired', 'Please sign in again.');
  end if;
  select s.id as sid, s.access_expires_at, s.revoked_at, s.last_seen_at, f.id as fid, f.status, f.academy_id,
         coalesce(fs.enabled, false) as enabled
    into v
  from app_private.family_sessions s
  join app_private.families f on f.id = s.family_id
  left join app_private.family_app_settings fs on fs.academy_id = f.academy_id
  where s.access_hash = p_access;
  if not found then
    return app_private.family_err(401, 'session_expired', 'Please sign in again.');
  end if;
  if v.status <> 'active' then   -- before the session itself: turning a family off ends its sessions, and the app says why
    return app_private.family_err(403, 'family_disabled', 'This family account has been turned off by the academy. Please contact the office.');
  end if;
  if v.revoked_at is not null or v.access_expires_at <= now() then
    return app_private.family_err(401, 'session_expired', 'Please sign in again.');
  end if;
  if not v.enabled then
    return app_private.family_err(403, 'family_disabled', 'The family app is not available for this academy right now. Please contact the office.');
  end if;
  if not exists (select 1 from app_private.family_children fc join public.students s on s.id = fc.student_id
                  where fc.family_id = v.fid and s.status = 'current' and s.deleted_at is null) then
    return app_private.family_err(403, 'family_disabled', 'No student is linked to this family. Please contact the academy.');
  end if;
  if v.last_seen_at < now() - interval '10 minutes' then
    update app_private.family_sessions set last_seen_at = now() where id = v.sid;
  end if;
  return jsonb_build_object('ok', true, 'session', v.sid, 'family', v.fid, 'academy', v.academy_id);
end $$;

/* The family's child (the app's child_id) → the student, or null: not linked to this family, unlinked, left the academy
   or removed. */
/* The family has accepted the academy's current consent text (as GET /me's consent.required, the other way round). */
create or replace function app_private.family_consented(p_family uuid, p_academy uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app_private.family_consents c
                 join app_private.family_app_settings fs on fs.academy_id = p_academy
                 where c.family_id = p_family and c.version = fs.consent_version)
$$;

create or replace function app_private.family_student(p_family uuid, p_child text)
returns public.students language plpgsql security definer set search_path = '' as $$
declare v public.students;
begin
  if app_private.family_uuid(p_child) is null then
    return null;
  end if;
  select s.* into v
  from app_private.family_children fc join public.students s on s.id = fc.student_id
  where fc.id = p_child::uuid and fc.family_id = p_family and s.status = 'current' and s.deleted_at is null;
  if not found then
    return null;
  end if;
  return v;
end $$;

-- ═══ 4. The pieces the app's screens are built from ══════════════════════════════════════════════════════════════════
/* A month of one student, in the app's words, from the portal's own month (student_month_json: the same statuses and
   the same attendance % the Student Profile shows). */
create or replace function app_private.family_month(p_student public.students, p_month text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_m jsonb := public.student_month_json(p_student.id, p_month); v_c jsonb := v_m -> 'counts';
        v_from date := (p_month || '-01')::date; v_pct numeric := (v_m -> 'counts' ->> 'attendance_pct')::numeric;
begin
  return jsonb_build_object(
    'summary', jsonb_build_object(
      'period', jsonb_build_object('from', to_char(v_from, 'YYYY-MM-DD'),
                                   'to', to_char((v_from + interval '1 month' - interval '1 day')::date, 'YYYY-MM-DD'),
                                   'label', to_char(v_from, 'Mon YYYY')),
      'present', jsonb_build_object('count', coalesce((v_c ->> 'present')::int, 0), 'percent', coalesce(v_pct, 0)),
      'absent', jsonb_build_object('count', coalesce((v_c ->> 'absent')::int, 0), 'percent', case when v_pct is null then 0 else 100 - v_pct end),
      'compensation', jsonb_build_object('count', coalesce((v_c ->> 'compensatory')::int, 0)),
      'rule_note', 'Make-up classes for a missed class do not change the %; a make-up for a holiday counts as present.'),
    'rows', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'date', r.date, 'start', r.time, 'end', to_char(coalesce(m.end_time, (r.time::time) + make_interval(mins => app_private.family_class_minutes(coalesce(m.batch_type, p_student.batch_type)))), 'HH24:MI'),
               'label', r.label, 'type', coalesce(m.batch_type, p_student.batch_type),
               -- the coach as the portal names them (People), else the schedule's own label
               'coach', coalesce((select pr.full_name from public.profiles pr where pr.id = m.coach_id), r.coach),
               'kind', case when r.status = 'compensatory' or r.for_date is not null then 'compensation'
                            when r.kind = 'extra' then 'extra' when r.kind = 'tournament' then 'tournament_prep' else 'regular' end,
               'status', r.status) order by r.date, r.time nulls last), '[]'::jsonb)
      from jsonb_to_recordset(v_m -> 'rows') as r(date date, time text, kind text, label text, status text, for_date date, coach text)
      left join lateral (
        select cs.end_time, cs.batch_type, cs.coach_id from public.class_session_students css join public.class_sessions cs on cs.id = css.session_id
        where css.student_id = p_student.id and cs.class_date = r.date and to_char(cs.start_time, 'HH24:MI') = r.time
        order by (cs.status = 'scheduled') desc limit 1) m on true));
end $$;

-- The child's next class that has not started yet (any month ahead).
create or replace function app_private.family_next_class(p_student uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with now_local as materialized (select (now() at time zone public.academy_tz()) as t)
  select app_private.family_slot(cs.class_date, cs.start_time, cs.end_time, cs.batch_label, cs.batch_type,
                                 coalesce((select pr.full_name from public.profiles pr where pr.id = cs.coach_id), cs.coach_name))
  from public.class_session_students css join public.class_sessions cs on cs.id = css.session_id, now_local n
  where css.student_id = p_student and cs.status = 'scheduled'
    and (cs.class_date > n.t::date or (cs.class_date = n.t::date and cs.start_time > n.t::time))
  order by cs.class_date, cs.start_time
  limit 1
$$;

-- Homework from the class logs of the child's classes (newest first): the class topic as the title, the homework text.
create or replace function app_private.family_homework(p_student uuid, p_cursor text, p_limit int)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_d date; v_id uuid; v_items jsonb; v_n int;
begin
  if p_cursor is not null then
    if p_cursor !~ '^\d{4}-\d{2}-\d{2}_[0-9a-f-]{36}$' then
      return null;
    end if;
    v_d := split_part(p_cursor, '_', 1)::date;
    v_id := split_part(p_cursor, '_', 2)::uuid;
  end if;
  with hw as (
    select b.id, b.work_date, b.topic, b.homework, b.created_at
    from public.batches b
    where b.deleted_at is null and nullif(btrim(coalesce(b.homework, '')), '') is not null
      and (v_d is null or (b.work_date, b.id) < (v_d, v_id))
      and exists (select 1 from public.attendance_requests q
                  where q.class_log_id = b.id and q.status <> 'withdrawn'
                    and (exists (select 1 from public.attendance_request_students x where x.request_id = q.id and x.student_id = p_student)
                         or exists (select 1 from public.class_session_students css join public.class_sessions cs on cs.id = css.session_id
                                     where cs.session_key = q.session_key and css.student_id = p_student)))
    order by b.work_date desc, b.id desc
    limit p_limit + 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'homework_id', h.id::text,
           'title', left(coalesce(nullif(btrim(h.topic), ''), 'Homework'), 120),
           'instructions', btrim(h.homework),
           'class_date', to_char(h.work_date, 'YYYY-MM-DD'),
           'assigned_on', to_char(h.work_date, 'YYYY-MM-DD'),
           'due_on', null,
           'remark_for_parents', null,
           '_cursor', to_char(h.work_date, 'YYYY-MM-DD') || '_' || h.id) order by h.work_date desc, h.id desc), '[]'::jsonb),
         count(*)
    into v_items, v_n
  from hw h;
  return jsonb_build_object(
    'items', (select coalesce(jsonb_agg(x - '_cursor' order by o), '[]'::jsonb) from jsonb_array_elements(v_items) with ordinality e(x, o) where o <= p_limit),
    'next_cursor', case when v_n > p_limit then v_items -> (p_limit - 1) ->> '_cursor' end);
end $$;

-- Syllabus of the child's current level, from the portal's syllabus_json (done → completed, being taught → current).
create or replace function app_private.family_syllabus(p_student uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb := public.syllabus_json(p_student, false); v_total int; v_done int;
begin
  if v is null then
    return jsonb_build_object('level_name', 'Level —', 'percent', 0, 'topics', '[]'::jsonb);
  end if;
  v_total := coalesce((v ->> 'total')::int, 0);
  v_done := coalesce((v ->> 'done')::int, 0);
  return jsonb_build_object(
    'level_name', coalesce(nullif(v ->> 'level_name', ''), app_private.family_level_name((v ->> 'current_level')::smallint)),
    'percent', case when v_total = 0 then 0 else round(100.0 * v_done / v_total) end,
    'topics', (select coalesce(jsonb_agg(jsonb_build_object(
                 'topic_id', t ->> 'topic_id',
                 'title', t ->> 'name',
                 'state', case t ->> 'status' when 'done' then 'completed' when 'waiting' then 'current' when 'continuing' then 'current' else 'upcoming' end,
                 'completed_on', case when t ->> 'status' = 'done' then t ->> 'done_on' end) order by (t ->> 'position')::int), '[]'::jsonb)
               from jsonb_array_elements(coalesce(v -> 'topics', '[]'::jsonb)) t));
end $$;

-- The app's per-class status and the day's status (a day with several classes shows the most important one).
create or replace function app_private.family_class_status(p_status text, p_kind text)
returns text language sql immutable set search_path = '' as $$
  select case p_status when 'present' then case when p_kind = 'extra' then 'extra' else 'present' end
                       when 'compensatory' then 'compensation' when 'waiting' then 'pending_approval'
                       when 'absent' then 'absent' when 'holiday' then 'holiday' when 'cancelled' then 'cancelled'
                       when 'upcoming' then 'upcoming' else 'pending_approval' end
$$;
create or replace function app_private.family_class_label(p_status text)
returns text language sql immutable set search_path = '' as $$
  select case p_status when 'present' then 'Present' when 'compensatory' then 'Make-up class' when 'waiting' then 'Waiting for approval'
                       when 'absent' then 'Absent' when 'holiday' then 'Holiday' when 'cancelled' then 'Cancelled'
                       when 'upcoming' then 'Scheduled' else 'Not recorded yet' end
$$;
create or replace function app_private.family_status_rank(p_status text)
returns int language sql immutable set search_path = '' as $$
  select case p_status when 'absent' then 1 when 'pending_approval' then 2 when 'compensation' then 3 when 'present' then 4
                       when 'extra' then 5 when 'upcoming' then 6 when 'cancelled' then 7 when 'holiday' then 8 else 9 end
$$;

-- ═══ 5. What the app calls (the server's secret key only) ════════════════════════════════════════════════════════════
create or replace function public.family_me(p_access text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb := app_private.family_ctx(p_access); v_fid uuid; v_acad uuid; fs app_private.family_app_settings;
begin
  if not (v ->> 'ok')::boolean then return v; end if;
  v_fid := (v ->> 'family')::uuid;
  v_acad := (v ->> 'academy')::uuid;
  select * into fs from app_private.family_app_settings where academy_id = v_acad;
  return jsonb_build_object('ok', true,
    'today', to_char(public.att_today(), 'YYYY-MM-DD'),   -- for the age categories (the server works them out: shared/ageSegregation.ts)
    'family', (select jsonb_build_object('display_name', f.display_name) from app_private.families f where f.id = v_fid),
    'consent', jsonb_build_object(
      'required', not exists (select 1 from app_private.family_consents c where c.family_id = v_fid and c.version = fs.consent_version),
      'version', fs.consent_version,
      'text', coalesce(fs.consent_text,
        'I am the parent or legal guardian of the student(s) listed in this app, and I agree that ' ||
        app_private.family_academy_name() ||
        ' shows their class schedule, attendance, homework, syllabus progress and tournament results to me in this app.')),
    'children', (select coalesce(jsonb_agg(jsonb_build_object(
                   'child_id', fc.id::text,
                   'display_name', s.full_name,
                   'student_code', coalesce(nullif(btrim(s.student_code), ''), '—'),
                   'dob', (select to_char(sc.date_of_birth, 'YYYY-MM-DD') from public.student_contacts sc where sc.student_id = s.id),
                   'level_name', app_private.family_level_name(s.level),
                   'branch_name', app_private.family_academy_name(),
                   'photo_url', null) order by fc.linked_at, s.full_name), '[]'::jsonb)
                 from app_private.family_children fc
                 join public.students s on s.id = fc.student_id
                 where fc.family_id = v_fid and s.status = 'current' and s.deleted_at is null));
end $$;

create or replace function public.family_consent_accept(p_access text, p_version text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb := app_private.family_ctx(p_access); v_fid uuid; v_acad uuid; v_now text;
begin
  if not (v ->> 'ok')::boolean then return v; end if;
  v_fid := (v ->> 'family')::uuid;
  v_acad := (v ->> 'academy')::uuid;
  select consent_version into v_now from app_private.family_app_settings where academy_id = v_acad;
  if p_version is distinct from v_now then
    return app_private.family_err(400, 'validation', 'This consent text has changed. Please read it again.',
                                  jsonb_build_object('fields', jsonb_build_object('version', 'Not the current version')));
  end if;
  insert into app_private.family_consents (family_id, version, session_id)
  values (v_fid, v_now, (v ->> 'session')::uuid)
  on conflict (family_id, version) do nothing;
  if found then
    insert into public.audit_logs (actor_user_id, action, target_type, target_id, metadata)
    values (null, 'family.consent_accepted', 'family', v_fid::text,
            jsonb_build_object('module', 'family_app', 'page', 'Family app', 'version', v_now));
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.family_academy(p_access text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb := app_private.family_ctx(p_access); v_acad uuid; fs app_private.family_app_settings;
        v_logo text; v_theme jsonb;
begin
  if not (v ->> 'ok')::boolean then return v; end if;
  v_acad := (v ->> 'academy')::uuid;
  select * into fs from app_private.family_app_settings where academy_id = v_acad;
  select s.logo_version into v_logo from public.app_settings s where s.id = 1;
  v_theme := jsonb_build_object('primary', '#1E1B4B', 'primary_dark', '#312E81', 'accent', '#D97706',
                                'accent_light', '#F59E0B', 'canvas', '#F8FAFC', 'surface', '#FFFFFF');
  select v_theme || coalesce(jsonb_object_agg(k, x), '{}'::jsonb) into v_theme
  from jsonb_each_text(fs.theme) t(k, x) where k in ('primary', 'primary_dark', 'accent', 'accent_light', 'canvas', 'surface') and x ~ '^#[0-9A-Fa-f]{6}$';
  return jsonb_build_object('ok', true,
    'logo_version', case when v_logo ~ '^[0-9a-f]{16}$' then v_logo end,   -- the server makes the address
    'academy', jsonb_build_object(
      'code', public.family_code_prefix(),
      'name', app_private.family_academy_name(),
      'short_name', public.family_code_prefix(),
      'city', coalesce(fs.city, ''),
      'logo_url', null,
      'time_zone', public.academy_tz(),
      'theme', v_theme,
      'quote', jsonb_build_object('text', coalesce(fs.quote_text, ''), 'author', coalesce(fs.quote_author, '')),
      'links', (select coalesce(jsonb_object_agg(k, x), '{}'::jsonb) from jsonb_each_text(fs.links) l(k, x)
                where k in ('website', 'instagram', 'facebook', 'youtube', 'linkedin', 'privacy_policy')
                  and x ~ '^https://[^\s]+$' and char_length(x) <= 300),   -- (a regex bound may not pass 255)
      -- the app's screen lists places: here the academy itself
      'branches', jsonb_build_array(jsonb_build_object('branch_id', v_acad::text, 'name', app_private.family_academy_name(),
        'city', case when app_private.family_mode() = 'online' then 'Online' else coalesce(fs.city, '') end)),
      'features', jsonb_build_object('next_class_countdown', true, 'highlights', true, 'leave_notice', true),
      'limits', jsonb_build_object('max_break_days', 14, 'notice_note_max', 240)));
end $$;

create or replace function public.family_events(p_access text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb := app_private.family_ctx(p_access); v_fid uuid; v_acad uuid; v_today date; v_consent boolean;
begin
  if not (v ->> 'ok')::boolean then return v; end if;
  v_fid := (v ->> 'family')::uuid;
  v_acad := (v ->> 'academy')::uuid;
  v_today := public.att_today();
  v_consent := app_private.family_consented(v_fid, v_acad);
  return jsonb_build_object('ok', true,
    'holidays', (
      with kids as (
        select fc.id as child_id, s.id as sid
        from app_private.family_children fc join public.students s on s.id = fc.student_id
        where fc.family_id = v_fid and s.status = 'current' and s.deleted_at is null),
      h as (
        select h.id, h.name, h.scope, (select min(d) from unnest(h.dates) d) as d1, (select max(d) from unnest(h.dates) d) as d2
        from public.holidays h
        where h.status = 'applied'),
      hk as (
        select h.*, array(select k.child_id::text from kids k
                          where h.scope = 'academy'
                             or exists (select 1 from public.class_sessions cs join public.class_session_students css on css.session_id = cs.id
                                         where cs.holiday_id = h.id and css.student_id = k.sid)
                          order by k.child_id) as kid_ids
        from h where h.d2 >= v_today and h.d1 <= v_today + 366)
      select coalesce(jsonb_agg(jsonb_build_object(
               'holiday_id', hk.id::text, 'name', hk.name,
               'from_date', to_char(hk.d1, 'YYYY-MM-DD'), 'to_date', to_char(hk.d2, 'YYYY-MM-DD'), 'note', null,
               'child_ids', case when cardinality(hk.kid_ids) = (select count(*) from kids) then '[]'::jsonb else to_jsonb(hk.kid_ids) end)
             order by hk.d1, hk.name), '[]'::jsonb)
      from hk where cardinality(hk.kid_ids) > 0),
    'tournaments', case when not v_consent then '[]'::jsonb else (
      with plays as (
        select fc.id::text as child_id, coalesce(tr.id, cs.id)::text as id, cs.class_date, cs.tournament, cs.batch_label, tr.title
        from app_private.family_children fc
        join public.students s on s.id = fc.student_id
        join public.class_session_students css on css.student_id = s.id
        join public.class_sessions cs on cs.id = css.session_id
        left join lateral (
          select t.id, t.title from public.tournaments t
          where t.status = 'applied' and t.tournament_date = cs.class_date
            and exists (select 1 from jsonb_array_elements(t.groups) g where g ->> 'session_key' = cs.session_key)
          order by t.created_at desc limit 1) tr on true
        where fc.family_id = v_fid and s.status = 'current' and s.deleted_at is null
          and cs.kind = 'tournament' and cs.status = 'scheduled' and cs.class_date between v_today and v_today + 366),
      one as (
        select p.id, min(p.class_date) as d,
               min(coalesce(nullif(btrim(p.title), ''), nullif(btrim(p.tournament ->> 'label'), ''), nullif(btrim(p.batch_label), ''), 'Tournament')) as name,
               to_jsonb(array_agg(distinct p.child_id order by p.child_id)) as kids,
               to_jsonb(array(select distinct x.l from plays p2, lateral jsonb_array_elements_text(
                                case when jsonb_typeof(p2.tournament -> 'levels') = 'array' then p2.tournament -> 'levels' else '[]'::jsonb end) x(l)
                              where p2.id = p.id order by x.l)) as cats
        from plays p group by p.id)
      select coalesce(jsonb_agg(jsonb_build_object(
               'tournament_id', x.id, 'name', x.name, 'from_date', to_char(x.d, 'YYYY-MM-DD'), 'to_date', null, 'city', null,
               'categories', x.cats, 'eligible_child_ids', x.kids, 'link_url', '') order by x.d, x.name, x.id), '[]'::jsonb)
      from (select * from one order by d, name, id limit 30) x) end);
end $$;

create or replace function public.family_alerts(p_access text, p_cursor text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb := app_private.family_ctx(p_access); v_fid uuid; v_us bigint; v_id uuid; v_items jsonb; v_n int;
begin
  if not (v ->> 'ok')::boolean then return v; end if;
  v_fid := (v ->> 'family')::uuid;
  if not app_private.family_consented(v_fid, (v ->> 'academy')::uuid) then
    return jsonb_build_object('ok', true, 'items', '[]'::jsonb, 'next_cursor', null, 'unread', 0);
  end if;
  if p_cursor is not null then
    if p_cursor !~ '^\d{1,20}_[0-9a-f-]{36}$' then
      return app_private.family_err(400, 'validation', 'This list cannot go further. Please refresh.');
    end if;
    v_us := split_part(p_cursor, '_', 1)::bigint;
    v_id := split_part(p_cursor, '_', 2)::uuid;
  end if;
  with page as (
    select a.*, floor(extract(epoch from a.created_at) * 1000000)::bigint as us
    from app_private.family_alerts a
    where a.family_id = v_fid and app_private.family_alert_visible(a.child_id)
      and (v_us is null or (floor(extract(epoch from a.created_at) * 1000000)::bigint, a.id) < (v_us, v_id))
    order by a.created_at desc, a.id desc
    limit 31)
  select coalesce(jsonb_agg(jsonb_build_object(
           'alert_id', p.id::text, 'type', p.type, 'title', p.title, 'body', p.body, 'child_id', p.child_id::text,
           'created_at', p.created_at, 'read', p.read_at is not null,
           'target', jsonb_strip_nulls(jsonb_build_object('screen', p.screen, 'id', p.target_id)),
           '_cursor', p.us || '_' || p.id) order by p.created_at desc, p.id desc), '[]'::jsonb), count(*)
    into v_items, v_n
  from page p;
  return jsonb_build_object('ok', true,
    'items', (select coalesce(jsonb_agg(x - '_cursor' order by o), '[]'::jsonb) from jsonb_array_elements(v_items) with ordinality e(x, o) where o <= 30),
    'next_cursor', case when v_n > 30 then v_items -> 29 ->> '_cursor' end,
    'unread', app_private.family_unread(v_fid));
end $$;

create or replace function public.family_child_profile(p_access text, p_child text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb := app_private.family_ctx(p_access); s public.students; v_fide text; v_rating int; v_format text; v_batch text; v_today date;
begin
  if not (v ->> 'ok')::boolean then return v; end if;
  s := app_private.family_student((v ->> 'family')::uuid, p_child);
  if s.id is null then return app_private.family_err(404, 'not_found', 'Student not found.'); end if;
  if not app_private.family_consented((v ->> 'family')::uuid, (v ->> 'academy')::uuid) then
    -- the app shows the consent first; the database holds the student's details back until it is given
    return app_private.family_err(403, 'consent_required', 'Please accept the family consent first.');
  end if;
  v_today := public.att_today();   -- here, not above: the academy (its time zone) is known once the child is found
  v_fide := coalesce(nullif(btrim(s.fide_id), ''), nullif(btrim(s.fide_classical_id), ''), nullif(btrim(s.fide_rapid_id), ''), nullif(btrim(s.fide_blitz_id), ''));
  v_rating := coalesce(s.fide_classical, s.fide_rapid, s.fide_blitz);
  v_format := case when s.fide_classical is not null then 'classical' when s.fide_rapid is not null then 'rapid' when s.fide_blitz is not null then 'blitz' end;
  -- the child's batch: the label of their latest or next class
  select cs.batch_label into v_batch
  from public.class_session_students css join public.class_sessions cs on cs.id = css.session_id
  where css.student_id = s.id and nullif(btrim(cs.batch_label), '') is not null
  order by abs(cs.class_date - v_today), cs.class_date desc limit 1;
  return jsonb_build_object('ok', true,
    'child_id', p_child,
    'profile', jsonb_build_object(
      '_today', to_char(v_today, 'YYYY-MM-DD'),   -- for the age category (the server works it out, then drops this)
      'full_name', s.full_name,
      'student_code', coalesce(nullif(btrim(s.student_code), ''), '—'),
      'date_of_birth', coalesce((select to_char(sc.date_of_birth, 'YYYY-MM-DD') from public.student_contacts sc where sc.student_id = s.id), ''),
      'level_name', app_private.family_level_name(s.level),
      'batch_name', coalesce(v_batch, app_private.family_batch_type(s.batch_type)),
      'batch_type', app_private.family_batch_type(s.batch_type),
      'branch_name', app_private.family_academy_name(),
      'coach_first_name', app_private.family_first_name((select p.full_name from public.profiles p where p.id = s.assigned_coach_id)),
      'joined_on', coalesce(to_char(coalesce(s.joining_date, s.start_date), 'YYYY-MM-DD'), ''),
      'status', case when public.student_on_break(s.id, v_today) then 'on_break' else 'active' end,
      'fide', case when v_fide is null then null else jsonb_build_object(
                'fide_id', v_fide,
                'rating', v_rating,
                'history', (select coalesce(jsonb_agg(jsonb_build_object('month', m, 'rating', r) order by m), '[]'::jsonb)
                            from (select distinct on (to_char(h.rated_on, 'YYYY-MM')) to_char(h.rated_on, 'YYYY-MM') as m, h.rating as r
                                  from public.fide_rating_history h
                                  where h.student_id = s.id and h.rating is not null and h.rated_on is not null
                                    and (v_format is null or h.format = v_format)
                                    and h.rated_on >= (v_today - interval '24 months')
                                  order by to_char(h.rated_on, 'YYYY-MM'), h.rated_on desc, h.id desc) z)) end,
      'online_ids', jsonb_strip_nulls(jsonb_build_object('chesscom', nullif(btrim(s.chesscom_username), ''), 'lichess', nullif(btrim(s.lichess_username), ''))),
      'guardians', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('relation', g.relation, 'name', g.name, 'phone', g.phone, 'email', g.email))
                                    order by g.position, g.name), '[]'::jsonb)
                    from app_private.family_guardians g where g.family_id = (v ->> 'family')::uuid)));
end $$;

create or replace function public.family_child_attendance(p_access text, p_child text, p_month text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb := app_private.family_ctx(p_access); s public.students; v_month text; v_m jsonb; v_first date;
begin
  if not (v ->> 'ok')::boolean then return v; end if;
  s := app_private.family_student((v ->> 'family')::uuid, p_child);
  if s.id is null then return app_private.family_err(404, 'not_found', 'Student not found.'); end if;
  if not app_private.family_consented((v ->> 'family')::uuid, (v ->> 'academy')::uuid) then
    -- the app shows the consent first; the database holds the student's details back until it is given
    return app_private.family_err(403, 'consent_required', 'Please accept the family consent first.');
  end if;
  v_month := coalesce(nullif(p_month, ''), to_char(public.att_today(), 'YYYY-MM'));
  if v_month !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    return app_private.family_err(400, 'validation', 'Month must be YYYY-MM.', jsonb_build_object('fields', jsonb_build_object('month', 'Use YYYY-MM')));
  end if;
  v_m := app_private.family_month(s, v_month);
  select least(min(cs.class_date), coalesce(s.joining_date, s.start_date)) into v_first
  from public.class_session_students css join public.class_sessions cs on cs.id = css.session_id where css.student_id = s.id;
  return jsonb_build_object('ok', true,
    'child_id', p_child,
    'month', v_month,
    'available_from', to_char(coalesce(least(v_first, (v_month || '-01')::date), (v_month || '-01')::date), 'YYYY-MM'),
    'summary', v_m -> 'summary',
    'days', (select coalesce(jsonb_agg(jsonb_build_object(
                      'date', d.date,
                      'status', (select x from unnest(d.st) x order by app_private.family_status_rank(x) limit 1),
                      'classes', d.classes) order by d.date), '[]'::jsonb)
             from (select r ->> 'date' as date,
                          array_agg(app_private.family_class_status(r ->> 'status', r ->> 'kind')) as st,
                          jsonb_agg(jsonb_build_object('start_time', coalesce(r ->> 'start', '—'), 'end_time', coalesce(r ->> 'end', '—'),
                                                       'batch_type', app_private.family_batch_type(r ->> 'type'), 'kind', r ->> 'kind',
                                                       'status', app_private.family_class_label(r ->> 'status')) order by r ->> 'start') as classes
                   from jsonb_array_elements(v_m -> 'rows') r group by r ->> 'date') d));
end $$;

create or replace function public.family_child_homework(p_access text, p_child text, p_cursor text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb := app_private.family_ctx(p_access); s public.students; v_hw jsonb;
begin
  if not (v ->> 'ok')::boolean then return v; end if;
  s := app_private.family_student((v ->> 'family')::uuid, p_child);
  if s.id is null then return app_private.family_err(404, 'not_found', 'Student not found.'); end if;
  if not app_private.family_consented((v ->> 'family')::uuid, (v ->> 'academy')::uuid) then
    -- the app shows the consent first; the database holds the student's details back until it is given
    return app_private.family_err(403, 'consent_required', 'Please accept the family consent first.');
  end if;
  v_hw := app_private.family_homework(s.id, nullif(p_cursor, ''), 20);
  if v_hw is null then
    return app_private.family_err(400, 'validation', 'This list has changed. Please reload it.', jsonb_build_object('fields', jsonb_build_object('cursor', 'Not valid')));
  end if;
  return jsonb_build_object('ok', true, 'child_id', p_child, 'items', v_hw -> 'items', 'next_cursor', v_hw -> 'next_cursor');
end $$;

create or replace function public.family_child_syllabus(p_access text, p_child text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb := app_private.family_ctx(p_access); s public.students; v_syl jsonb;
begin
  if not (v ->> 'ok')::boolean then return v; end if;
  s := app_private.family_student((v ->> 'family')::uuid, p_child);
  if s.id is null then return app_private.family_err(404, 'not_found', 'Student not found.'); end if;
  if not app_private.family_consented((v ->> 'family')::uuid, (v ->> 'academy')::uuid) then
    -- the app shows the consent first; the database holds the student's details back until it is given
    return app_private.family_err(403, 'consent_required', 'Please accept the family consent first.');
  end if;
  v_syl := app_private.family_syllabus(s.id);
  return jsonb_build_object('ok', true, 'child_id', p_child) || v_syl;
end $$;

create or replace function public.family_child_achievements(p_access text, p_child text, p_cursor text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb := app_private.family_ctx(p_access); s public.students; v_d date; v_id uuid; v_items jsonb; v_n int;
begin
  if not (v ->> 'ok')::boolean then return v; end if;
  s := app_private.family_student((v ->> 'family')::uuid, p_child);
  if s.id is null then return app_private.family_err(404, 'not_found', 'Student not found.'); end if;
  if not app_private.family_consented((v ->> 'family')::uuid, (v ->> 'academy')::uuid) then
    -- the app shows the consent first; the database holds the student's details back until it is given
    return app_private.family_err(403, 'consent_required', 'Please accept the family consent first.');
  end if;
  if nullif(p_cursor, '') is not null then
    if p_cursor !~ '^\d{4}-\d{2}-\d{2}_[0-9a-f-]{36}$' then
      return app_private.family_err(400, 'validation', 'This list has changed. Please reload it.', jsonb_build_object('fields', jsonb_build_object('cursor', 'Not valid')));
    end if;
    v_d := split_part(p_cursor, '_', 1)::date;
    v_id := split_part(p_cursor, '_', 2)::uuid;
  end if;
  -- Outside tournaments only (as the Student Profile): never the evidence link or the notes
  with t as (
    select tr.id, coalesce(tr.tournament_date, '1900-01-01'::date) as d, tr.tournament_date, tr.tournament_name, tr.category, tr.position, tr.awards
    from public.tournament_records tr
    where tr.student_id = s.id and tr.deleted_at is null and tr.category in ('district', 'state', 'fide') and tr.session_id is null
      and (v_d is null or (coalesce(tr.tournament_date, '1900-01-01'::date), tr.id) < (v_d, v_id))
    order by 2 desc, tr.id desc
    limit 21)
  select coalesce(jsonb_agg(jsonb_build_object(
           'achievement_id', t.id::text,
           'title', case when t.position is not null then app_private.family_ordinal(t.position) || ' place' else 'Took part' end,
           'event_name', coalesce(nullif(btrim(t.tournament_name), ''), 'Tournament'),
           'date', coalesce(to_char(t.tournament_date, 'YYYY-MM-DD'), ''),
           'position', app_private.family_ordinal(t.position),
           'award', nullif(array_to_string(array(select initcap(a) from unnest(t.awards) a), ', '), ''),
           'category', case t.category when 'district' then 'District' when 'state' then 'State' when 'fide' then 'FIDE rated' end,
           '_cursor', to_char(t.d, 'YYYY-MM-DD') || '_' || t.id) order by t.d desc, t.id desc), '[]'::jsonb),
         count(*)
    into v_items, v_n
  from t;
  return jsonb_build_object('ok', true, 'child_id', p_child,
    'items', (select coalesce(jsonb_agg(x - '_cursor' order by o), '[]'::jsonb) from jsonb_array_elements(v_items) with ordinality e(x, o) where o <= 20),
    'next_cursor', case when v_n > 20 then v_items -> 19 ->> '_cursor' end);
end $$;

-- Leave notices come with the staff side (features.leave_notice is false until then): an empty list, and no create.
create or replace function public.family_child_notices(p_access text, p_child text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb := app_private.family_ctx(p_access); s public.students;
begin
  if not (v ->> 'ok')::boolean then return v; end if;
  s := app_private.family_student((v ->> 'family')::uuid, p_child);
  if s.id is null then return app_private.family_err(404, 'not_found', 'Student not found.'); end if;
  if not app_private.family_consented((v ->> 'family')::uuid, (v ->> 'academy')::uuid) then
    return app_private.family_err(403, 'consent_required', 'Please accept the family consent first.');
  end if;
  return jsonb_build_object('ok', true, 'child_id', p_child,
    'items', (select coalesce(jsonb_agg(app_private.family_notice_json(n) order by n.created_at desc, n.id desc), '[]'::jsonb)
              from (select * from app_private.family_notices n
                    where n.child_id = p_child::uuid and n.family_id = (v ->> 'family')::uuid
                    order by n.created_at desc, n.id desc limit 50) n));
end $$;

create or replace function public.family_child_notice_create(p_access text, p_child text, p_kind text, p_from text, p_to text,
                                                             p_note text, p_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb := app_private.family_ctx(p_access); s public.students; v_fid uuid; v_acad uuid; v_from date; v_to date;
        v_note text := btrim(coalesce(p_note, '')); v_today date := public.att_today(); n app_private.family_notices;
begin
  if not (v ->> 'ok')::boolean then return v; end if;
  v_fid := (v ->> 'family')::uuid;
  v_acad := (v ->> 'academy')::uuid;
  s := app_private.family_student(v_fid, p_child);
  if s.id is null then return app_private.family_err(404, 'not_found', 'Student not found.'); end if;
  if not app_private.family_consented(v_fid, v_acad) then
    return app_private.family_err(403, 'consent_required', 'Please accept the family consent first.');
  end if;
  if p_key is null or p_key !~ '^[A-Za-z0-9._:-]{8,100}$' then
    return app_private.family_err(400, 'validation', 'Please try again.', jsonb_build_object('fields', jsonb_build_object('idempotency_key', 'Missing or invalid')));
  end if;
  select * into n from app_private.family_notices where family_id = v_fid and idem_key = p_key;
  if found then
    return jsonb_build_object('ok', true, 'notice', app_private.family_notice_json(n));   -- sent before: the same notice
  end if;
  if p_kind is null or p_kind not in ('single_day', 'short_break') then
    return app_private.family_err(400, 'validation', 'Choose a single day or a short break.', jsonb_build_object('fields', jsonb_build_object('kind', 'single_day or short_break')));
  end if;
  v_from := app_private.family_date(p_from);
  v_to := case when p_kind = 'single_day' then v_from else app_private.family_date(p_to) end;
  if v_from is null or v_from < v_today then
    return app_private.family_err(400, 'validation', 'Date must be today or later in academy time.', jsonb_build_object('fields', jsonb_build_object('from_date', 'Date must be today or later')));
  end if;
  if v_from > v_today + 90 then
    return app_private.family_err(400, 'validation', 'A notice can be sent up to 90 days ahead.', jsonb_build_object('fields', jsonb_build_object('from_date', 'Too far ahead')));
  end if;
  if v_to is null or v_to < v_from then
    return app_private.family_err(400, 'validation', 'End date must be on or after start date.', jsonb_build_object('fields', jsonb_build_object('to_date', 'Invalid date range')));
  end if;
  if v_to - v_from + 1 > 14 then
    return app_private.family_err(400, 'validation', 'Short break cannot exceed 14 days.', jsonb_build_object('fields', jsonb_build_object('to_date', 'Exceeds max break days')));
  end if;
  if char_length(v_note) < 1 or char_length(v_note) > 240 then
    return app_private.family_err(400, 'validation', 'Please enter a valid short note.', jsonb_build_object('fields', jsonb_build_object('note', 'Invalid note length')));
  end if;
  if (select count(*) from app_private.family_notices x where x.family_id = v_fid and x.created_at > now() - interval '1 day') >= 20 then
    return app_private.family_err(429, 'rate_limited', 'Too many notices today. Please message the academy.');
  end if;
  insert into app_private.family_notices (family_id, child_id, student_id, kind, from_date, to_date, note, idem_key)
  values (v_fid, p_child::uuid, s.id, p_kind, v_from, v_to, v_note, p_key)
  on conflict (family_id, idem_key) do nothing
  returning * into n;
  if n.id is null then   -- the same key at the same moment (a double tap): the one that won
    select * into n from app_private.family_notices where family_id = v_fid and idem_key = p_key;
    return jsonb_build_object('ok', true, 'notice', app_private.family_notice_json(n));
  end if;
  insert into public.audit_logs (actor_user_id, action, target_type, target_id, metadata)
  values (null, 'family.notice_sent', 'family', v_fid::text,
          jsonb_build_object('module', 'family_app', 'page', 'Family app', 'notice_id', n.id, 'student_id', s.id, 'kind', n.kind,
                             'from_date', n.from_date, 'to_date', n.to_date));
  return jsonb_build_object('ok', true, 'created', true, 'notice', app_private.family_notice_json(n));
end $$;

create or replace function public.family_device_set(p_access text, p_platform text, p_token text, p_enabled boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb := app_private.family_ctx(p_access); v_ok boolean;
begin
  if not (v ->> 'ok')::boolean then return v; end if;
  if p_platform is null or p_platform not in ('android', 'ios', 'web') then
    return app_private.family_err(400, 'validation', 'Unknown platform.', jsonb_build_object('fields', jsonb_build_object('platform', 'android, ios or web')));
  end if;
  -- the app sends a stand-in ("disabled", "revoked", "web_denied", …) when there is no real push token
  v_ok := coalesce(p_enabled, false) and p_token is not null and char_length(p_token) between 20 and 4096 and p_token ~ '^[A-Za-z0-9:_.\-]+$';
  if v_ok then
    -- one phone, one family: a sign-in from before that never reached the server gets no more pushes here
    update app_private.family_devices set push_token = null, enabled = false, updated_at = now()
     where push_token = p_token and session_id <> (v ->> 'session')::uuid;
  end if;
  insert into app_private.family_devices (session_id, family_id, platform, push_token, enabled, updated_at)
  values ((v ->> 'session')::uuid, (v ->> 'family')::uuid, p_platform, case when v_ok then p_token end, v_ok, now())
  on conflict (session_id) do update set platform = excluded.platform, push_token = excluded.push_token,
                                         enabled = excluded.enabled, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.family_deletion_request(p_access text, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb := app_private.family_ctx(p_access); v_fid uuid; v_acad uuid; v_id uuid; v_due timestamptz := now() + interval '7 days';
begin
  if not (v ->> 'ok')::boolean then return v; end if;
  v_fid := (v ->> 'family')::uuid;
  v_acad := (v ->> 'academy')::uuid;
  if char_length(coalesce(p_reason, '')) > 500 then
    return app_private.family_err(400, 'validation', 'Please keep the reason under 500 characters.', jsonb_build_object('fields', jsonb_build_object('reason', 'Too long')));
  end if;
  perform 1 from app_private.families where id = v_fid for update;
  select id, due_at into v_id, v_due from app_private.family_deletion_requests r where r.family_id = v_fid and r.status = 'open';
  if v_id is null then
    v_due := now() + interval '7 days';
    insert into app_private.family_deletion_requests (family_id, reason, due_at)
    values (v_fid, nullif(btrim(coalesce(p_reason, '')), ''), v_due)
    returning id into v_id;
    insert into public.audit_logs (actor_user_id, action, target_type, target_id, metadata)
    values (null, 'family.deletion_requested', 'family', v_fid::text,
            jsonb_build_object('module', 'family_app', 'page', 'Family app', 'request_id', v_id, 'due_at', v_due));
  end if;
  update app_private.family_codes set status = 'revoked', revoked_at = now() where family_id = v_fid and status = 'active';
  update app_private.family_sessions set revoked_at = now(), revoked_reason = 'deletion_requested' where family_id = v_fid and revoked_at is null;
  delete from app_private.family_devices where family_id = v_fid;
  return jsonb_build_object('ok', true, 'due_at', v_due);
end $$;

-- ═══ 6. Signing in ═══════════════════════════════════════════════════════════════════════════════════════════════════
/* The throttle: per device address (the server's hash of the IP) and for everyone together, over 15 minutes. */
create or replace function app_private.family_throttle(p_ip text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_ip int; v_all int; v_oldest timestamptz;
begin
  delete from app_private.family_signin_failures where at < now() - interval '1 day';
  select count(*), min(at) into v_ip, v_oldest from app_private.family_signin_failures
  where ip_hash = p_ip and at > now() - interval '15 minutes';
  select count(*) into v_all from app_private.family_signin_failures where at > now() - interval '15 minutes';
  if v_ip >= 10 or v_all >= 500 then
    return app_private.family_err(429, 'rate_limited', 'Too many tries. Please wait a few minutes and try again.',
      jsonb_build_object('retry_after', greatest(30, ceil(extract(epoch from (coalesce(v_oldest, now()) + interval '15 minutes' - now())))::int)));
  end if;
  return null;
end $$;

create or replace function app_private.family_session_new(p_family uuid, p_access text, p_refresh text, p_access_ttl int,
                                                          p_refresh_ttl int, p_platform text, p_app_version text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_access !~ '^[0-9a-f]{64}$' or p_refresh !~ '^[0-9a-f]{64}$' or p_access = p_refresh then
    raise exception 'Bad session.' using errcode = '22023';
  end if;
  -- after a deletion request or "turn off" that is being saved right now: it holds this row, so this waits for it
  perform 1 from app_private.families where id = p_family and status = 'active' for update;
  if not found or exists (select 1 from app_private.family_deletion_requests r where r.family_id = p_family and r.status = 'open') then
    raise exception 'This code is not valid any more. Please ask the academy for a new code.' using errcode = 'P0001';
  end if;
  insert into app_private.family_sessions (family_id, access_hash, access_expires_at, refresh_hash, refresh_expires_at, platform, app_version)
  values (p_family, p_access, now() + make_interval(secs => greatest(60, least(coalesce(p_access_ttl, 900), 3600))),
          p_refresh, now() + make_interval(days => greatest(1, least(coalesce(p_refresh_ttl, 60), 180))),
          case when p_platform in ('android', 'ios', 'web') then p_platform end, left(p_app_version, 20))
  returning id into v_id;
  return v_id;
end $$;

/* Sign-in, step 1: the family code. When the family has a sign-in e-mail (and the academy wants it), an OTP goes there
   (the server sends it: this returns the address to the server only), else the code alone signs in. p_test_otp: the
   server's test mode (never in production) asks for the fixed test OTP whatever the setting. */
create or replace function public.family_sign_in_start(p_prefix text, p_code_hash text, p_challenge uuid, p_otp_hash text,
                                                       p_access text, p_refresh text, p_access_ttl int, p_refresh_ttl int,
                                                       p_platform text, p_app_version text, p_ip_hash text, p_test_otp boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb; c record; v_sid uuid; v_recent int;
begin
  v := app_private.family_throttle(p_ip_hash);
  if v is not null then return v; end if;
  select fc.id as code_id, fc.status as cstatus, fc.expires_at, fc.uses, fc.max_uses, f.id as fid, f.status as fstatus,
         f.signin_email, f.academy_id, coalesce(fs.enabled, false) as enabled, coalesce(fs.otp_mode, 'when_email') as otp_mode
    into c
  from app_private.family_codes fc
  join app_private.families f on f.id = fc.family_id
  left join app_private.family_app_settings fs on fs.academy_id = f.academy_id
  where fc.code_hash = p_code_hash and upper(coalesce(p_prefix, '')) = public.family_code_prefix();
  -- a family turned off has no working code any more: it is told why, not "ask for a new code"
  if not found or (c.fstatus = 'active' and (c.cstatus <> 'active' or c.expires_at <= now() or c.uses >= c.max_uses)) then
    insert into app_private.family_signin_failures (ip_hash, kind) values (p_ip_hash, 'code');
    return app_private.family_err(401, 'invalid_code', 'This code is not valid or has expired. Please ask the academy for a new code.');
  end if;
  if c.fstatus <> 'active' then
    return app_private.family_err(403, 'family_disabled', 'This family account has been turned off by the academy. Please contact the office.');
  end if;
  if not c.enabled then
    return app_private.family_err(403, 'family_disabled', 'The family app is not available for this academy right now. Please contact the office.');
  end if;
  if not exists (select 1 from app_private.family_children fc join public.students s on s.id = fc.student_id
                  where fc.family_id = c.fid and s.status = 'current' and s.deleted_at is null) then
    return app_private.family_err(403, 'family_disabled', 'No student is linked to this family. Please contact the academy.');
  end if;
  if coalesce(p_test_otp, false) or (c.otp_mode = 'when_email' and c.signin_email is not null) then
    select count(*) into v_recent from app_private.family_challenges where code_id = c.code_id and created_at > now() - interval '15 minutes';
    if v_recent >= 5 then
      return app_private.family_err(429, 'rate_limited', 'Too many codes asked for. Please wait a few minutes and try again.',
                                    jsonb_build_object('retry_after', 300));
    end if;
    insert into app_private.family_challenges (id, family_id, code_id, otp_hash, expires_at)
    values (p_challenge, c.fid, c.code_id, p_otp_hash, now() + interval '10 minutes');
    return jsonb_build_object('ok', true, 'next', 'otp', 'challenge_id', p_challenge::text,
                              'send_to', case when coalesce(p_test_otp, false) then null else c.signin_email end,
                              'resend_after_seconds', 30);
  end if;
  v_sid := app_private.family_session_new(c.fid, p_access, p_refresh, p_access_ttl, p_refresh_ttl, p_platform, p_app_version);
  update app_private.family_codes set uses = uses + 1 where id = c.code_id;
  insert into public.audit_logs (actor_user_id, action, target_type, target_id, metadata)
  values (null, 'family.signed_in', 'family', c.fid::text,
          jsonb_build_object('module', 'family_app', 'page', 'Family app', 'session_id', v_sid, 'platform', p_platform, 'with', 'code'));
  return jsonb_build_object('ok', true, 'next', 'done');
end $$;

/* Sign-in, step 2: the OTP. Five wrong tries end the challenge. */
create or replace function public.family_sign_in_verify(p_challenge text, p_otp_hash text, p_access text, p_refresh text,
                                                        p_access_ttl int, p_refresh_ttl int, p_platform text, p_app_version text,
                                                        p_ip_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb; ch app_private.family_challenges; c record; v_sid uuid;
begin
  v := app_private.family_throttle(p_ip_hash);
  if v is not null then return v; end if;
  if app_private.family_uuid(p_challenge) is not null then
    select * into ch from app_private.family_challenges
    where id = p_challenge::uuid and used_at is null and expires_at > now() and attempts < 5
    for update;
  end if;
  if ch.id is null then
    insert into app_private.family_signin_failures (ip_hash, kind) values (p_ip_hash, 'otp');
    return app_private.family_err(401, 'invalid_otp', 'This code is not valid or has expired. Please start again.');
  end if;
  if ch.otp_hash is distinct from p_otp_hash then
    update app_private.family_challenges set attempts = attempts + 1, used_at = case when attempts + 1 >= 5 then now() end where id = ch.id;
    insert into app_private.family_signin_failures (ip_hash, kind) values (p_ip_hash, 'otp');
    return app_private.family_err(401, 'invalid_otp', case when ch.attempts + 1 >= 5 then 'Too many wrong tries. Please start again.'
                                                           else 'That code is not right. Please check it and try again.' end);
  end if;
  select fc.status as cstatus, fc.expires_at, fc.uses, fc.max_uses, f.status as fstatus, f.academy_id, coalesce(fs.enabled, false) as enabled
    into c
  from app_private.family_codes fc join app_private.families f on f.id = fc.family_id
  left join app_private.family_app_settings fs on fs.academy_id = f.academy_id
  where fc.id = ch.code_id;
  if c.fstatus = 'active' and (c.cstatus <> 'active' or c.expires_at <= now() or c.uses >= c.max_uses) then
    return app_private.family_err(401, 'invalid_code', 'This code is not valid or has expired. Please ask the academy for a new code.');
  end if;
  if c.fstatus <> 'active' or not c.enabled then
    return app_private.family_err(403, 'family_disabled', 'This family account has been turned off by the academy. Please contact the office.');
  end if;
  update app_private.family_challenges set used_at = now() where id = ch.id;
  v_sid := app_private.family_session_new(ch.family_id, p_access, p_refresh, p_access_ttl, p_refresh_ttl, p_platform, p_app_version);
  update app_private.family_codes set uses = uses + 1 where id = ch.code_id;
  insert into public.audit_logs (actor_user_id, action, target_type, target_id, metadata)
  values (null, 'family.signed_in', 'family', ch.family_id::text,
          jsonb_build_object('module', 'family_app', 'page', 'Family app', 'session_id', v_sid, 'platform', p_platform, 'with', 'code_and_otp'));
  return jsonb_build_object('ok', true);
end $$;

/* A new access token and a new refresh token for the refresh token. A refresh token used again after it was replaced
   (more than 10 minutes later: a reply lost on a mobile network is forgiven) ends that session: someone else may have it. */
create or replace function public.family_session_refresh(p_refresh text, p_access text, p_new_refresh text, p_access_ttl int,
                                                         p_refresh_ttl int, p_app_version text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s app_private.family_sessions; f app_private.families; v_enabled boolean; v_grace boolean := false;
begin
  if p_refresh is null or p_refresh !~ '^[0-9a-f]{64}$' then
    return app_private.family_err(401, 'session_expired', 'Please sign in again.');
  end if;
  select * into s from app_private.family_sessions where refresh_hash = p_refresh for update;
  if s.id is null then
    select * into s from app_private.family_sessions where refresh_prev_hash = p_refresh for update;
    v_grace := true;
  end if;
  if s.id is null then
    return app_private.family_err(401, 'session_expired', 'Please sign in again.');
  end if;
  select * into f from app_private.families where id = s.family_id;
  if f.status <> 'active' then   -- before the session itself, as in family_ctx
    return app_private.family_err(403, 'family_disabled', 'This family account has been turned off by the academy. Please contact the office.');
  end if;
  if s.revoked_at is not null then
    return app_private.family_err(401, 'session_expired', 'Please sign in again.');
  end if;
  if v_grace then
    if s.rotated_at < now() - interval '10 minutes' then
      -- the token before the last one, long after it was replaced: someone else may hold a copy → the session ends
      update app_private.family_sessions set revoked_at = now(), revoked_reason = 'refresh_reused' where id = s.id;
      insert into public.audit_logs (actor_user_id, action, target_type, target_id, metadata)
      values (null, 'family.session_reuse', 'family', s.family_id::text,
              jsonb_build_object('module', 'family_app', 'page', 'Family app', 'session_id', s.id));
      return app_private.family_err(401, 'session_expired', 'Please sign in again.');
    end if;
    -- within 10 minutes of the last change: the phone most likely never got that answer (a reply lost on a mobile
    -- network), so it gets a new pair again; the pair it lost stops working, the 10 minutes do not start again
  end if;
  if s.refresh_expires_at <= now() then
    return app_private.family_err(401, 'session_expired', 'Please sign in again.');
  end if;
  select coalesce((select enabled from app_private.family_app_settings where academy_id = f.academy_id), false) into v_enabled;
  if not v_enabled then
    return app_private.family_err(403, 'family_disabled', 'The family app is not available for this academy right now. Please contact the office.');
  end if;
  if p_access !~ '^[0-9a-f]{64}$' or p_new_refresh !~ '^[0-9a-f]{64}$' or p_access = p_new_refresh then
    raise exception 'Bad session.' using errcode = '22023';
  end if;
  update app_private.family_sessions
     set access_hash = p_access,
         access_expires_at = now() + make_interval(secs => greatest(60, least(coalesce(p_access_ttl, 900), 3600))),
         refresh_prev_hash = case when v_grace then refresh_prev_hash else refresh_hash end, refresh_hash = p_new_refresh,
         rotated_at = case when v_grace then rotated_at else now() end,
         refresh_expires_at = now() + make_interval(days => greatest(1, least(coalesce(p_refresh_ttl, 60), 180))),
         last_seen_at = now(), app_version = coalesce(left(p_app_version, 20), app_version)
   where id = s.id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.family_sign_out(p_refresh text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if p_refresh ~ '^[0-9a-f]{64}$' then
    update app_private.family_sessions set revoked_at = now(), revoked_reason = 'signed_out'
     where (refresh_hash = p_refresh or refresh_prev_hash = p_refresh) and revoked_at is null;
  end if;
  return jsonb_build_object('ok', true);   -- always: signing out never fails, and says nothing about the token
end $$;

create or replace function public.family_sign_out_all(p_access text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb := app_private.family_ctx(p_access); v_fid uuid; v_acad uuid; v_n int;
begin
  if not (v ->> 'ok')::boolean then return v; end if;
  v_fid := (v ->> 'family')::uuid;
  v_acad := (v ->> 'academy')::uuid;
  update app_private.family_sessions set revoked_at = now(), revoked_reason = 'signed_out_everywhere'
   where family_id = v_fid and revoked_at is null;
  get diagnostics v_n = row_count;
  insert into public.audit_logs (actor_user_id, action, target_type, target_id, metadata)
  values (null, 'family.signed_out_everywhere', 'family', v_fid::text,
          jsonb_build_object('module', 'family_app', 'page', 'Family app', 'sessions', v_n));
  return jsonb_build_object('ok', true);
end $$;

-- ═══ 7. Staff: families, children, codes, the app's settings (Admin + Super Admin; never a coach) ════════════════════
/* The family, when the actor may manage it (Admin / Super Admin; the server also asks for the Contacts PIN). A family with
   no child left (its student deleted for good; unlinking the last one is refused) is the Super Admins' only. */
create or replace function app_private.family_for_staff(p_actor uuid, p_family uuid)
returns app_private.families language plpgsql security definer set search_path = '' as $$
declare f app_private.families;
begin
  perform public.require_staff_actor(p_actor);
  select * into f from app_private.families where id = p_family and academy_id = public.default_academy();
  if f.id is null then
    raise exception 'Family not found.' using errcode = 'P0002';
  end if;
  if public.actor_role(p_actor) is distinct from 'super_admin'
     and not exists (select 1 from app_private.family_children fc where fc.family_id = f.id) then
    raise exception 'Family not found.' using errcode = 'P0002';
  end if;
  return f;
end $$;

/* One family as the staff screen shows it, or null when the caller may not see it (the rule of family_for_staff): its
   children, guardians, the current code's hint (never a code), devices signed in.
   Every staff change answers with it, so the screen redraws that one row instead of loading the whole list again. */
create or replace function app_private.family_staff_card(p_family uuid, p_academy uuid, p_super boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
      'id', f.id, 'display_name', f.display_name, 'signin_email', f.signin_email, 'status', f.status,
      'disabled_reason', f.disabled_reason, 'created_at', f.created_at,
      'children', (select coalesce(jsonb_agg(jsonb_build_object('student_id', s.id, 'name', s.full_name, 'student_code', s.student_code,
                                                                'status', s.status) order by s.full_name), '[]'::jsonb)
                   from app_private.family_children fc join public.students s on s.id = fc.student_id
                   where fc.family_id = f.id),
      'guardians', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('relation', g.relation, 'name', g.name, 'phone', g.phone, 'email', g.email))
                                              order by g.position), '[]'::jsonb) from app_private.family_guardians g where g.family_id = f.id),
      'code', (select jsonb_build_object('hint', c.hint, 'expires_at', c.expires_at, 'uses', c.uses, 'max_uses', c.max_uses)
               from app_private.family_codes c where c.family_id = f.id and c.status = 'active' and c.expires_at > now() and c.uses < c.max_uses
               order by c.created_at desc limit 1),
      'devices', (select count(*) from app_private.family_sessions x where x.family_id = f.id and x.revoked_at is null and x.refresh_expires_at > now()),
      'deletion_requested', exists (select 1 from app_private.family_deletion_requests r where r.family_id = f.id and r.status = 'open'),
      'deletion', (select jsonb_build_object('requested_at', r.created_at, 'due_at', r.due_at, 'reason', r.reason)
                   from app_private.family_deletion_requests r where r.family_id = f.id and r.status = 'open' order by r.created_at desc limit 1))
  from app_private.families f
  where f.id = p_family and f.academy_id = p_academy
    and (p_super or exists (select 1 from app_private.family_children fc where fc.family_id = f.id))
$$;

create or replace function app_private.family_staff_log(p_actor uuid, p_action text, p_family uuid, p_meta jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_logs (actor_user_id, action, target_type, target_id, metadata)
  values (p_actor, p_action, 'family', p_family::text, jsonb_build_object('module', 'family_app', 'page', 'Family app') || coalesce(p_meta, '{}'::jsonb));
end $$;

create or replace function app_private.family_guardians_set(p_family uuid, p_guardians jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare g jsonb; i int := 0;
begin
  if p_guardians is null then return; end if;
  if jsonb_typeof(p_guardians) <> 'array' or jsonb_array_length(p_guardians) > 4 then
    raise exception 'Give at most four guardians.' using errcode = '22023';
  end if;
  delete from app_private.family_guardians where family_id = p_family;
  for g in select * from jsonb_array_elements(p_guardians) loop
    i := i + 1;
    insert into app_private.family_guardians (family_id, relation, name, phone, email, position)
    values (p_family, btrim(coalesce(g ->> 'relation', 'Parent')), btrim(coalesce(g ->> 'name', '')),
            nullif(btrim(coalesce(g ->> 'phone', '')), ''), nullif(lower(btrim(coalesce(g ->> 'email', ''))), ''), i);
  end loop;
end $$;

create or replace function public.family_staff_list(p_actor uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_acad uuid; v_super boolean;
begin
  perform public.require_staff_actor(p_actor);
  v_acad := public.default_academy();
  v_super := public.actor_role(p_actor) is not distinct from 'super_admin';
  return jsonb_build_object('ok', true,
    'settings', (select jsonb_build_object('enabled', coalesce(fs.enabled, false), 'otp_mode', coalesce(fs.otp_mode, 'when_email'),
                                           'code_days', coalesce(fs.code_days, 30), 'code_max_uses', coalesce(fs.code_max_uses, 10))
                 from (select 1) one left join app_private.family_app_settings fs on fs.academy_id = v_acad),
    'families', (select coalesce(jsonb_agg(z.c order by z.n, z.id), '[]'::jsonb)
                 from (select app_private.family_staff_card(f.id, v_acad, v_super) c, f.display_name n, f.id
                       from app_private.families f where f.academy_id = v_acad) z
                 where z.c is not null));
end $$;

create or replace function public.family_staff_create(p_actor uuid, p_display_name text, p_email text, p_students uuid[], p_guardians jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_acad uuid; v_id uuid; v_s uuid;
begin
  perform public.require_staff_actor(p_actor);
  v_acad := public.default_academy();
  if p_students is null or cardinality(p_students) = 0 or cardinality(p_students) > 8 then
    raise exception 'Link one to eight students.' using errcode = '22023';
  end if;
  foreach v_s in array p_students loop
    if not exists (select 1 from public.students s where s.id = v_s and s.deleted_at is null) then
      raise exception 'Student not found.' using errcode = 'P0002';
    end if;
  end loop;
  insert into app_private.families (academy_id, display_name, signin_email, created_by)
  values (v_acad, btrim(coalesce(p_display_name, '')), nullif(lower(btrim(coalesce(p_email, ''))), ''), p_actor)
  returning id into v_id;
  insert into app_private.family_children (family_id, student_id, linked_by)
  select v_id, x, p_actor from (select distinct unnest(p_students) x) z;
  perform app_private.family_guardians_set(v_id, p_guardians);
  perform app_private.family_staff_log(p_actor, 'family.created', v_id, jsonb_build_object('students', to_jsonb(p_students)));
  return jsonb_build_object('ok', true, 'id', v_id, 'family', app_private.family_staff_card(v_id, v_acad,
    public.actor_role(p_actor) is not distinct from 'super_admin'));
end $$;

create or replace function public.family_staff_update(p_actor uuid, p_family uuid, p_display_name text, p_email text, p_guardians jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare f app_private.families;
begin
  perform public.require_staff_actor(p_actor);   -- who acts, first (the row guard and the audit see it)
  f := app_private.family_for_staff(p_actor, p_family);
  update app_private.families
     set display_name = coalesce(nullif(btrim(coalesce(p_display_name, '')), ''), display_name),
         signin_email = case when p_email is null then signin_email else nullif(lower(btrim(p_email)), '') end,
         updated_at = now()
   where id = f.id;
  perform app_private.family_guardians_set(f.id, p_guardians);
  perform app_private.family_staff_log(p_actor, 'family.updated', f.id,
    jsonb_build_object('fields', to_jsonb(array_remove(array[case when p_display_name is not null then 'display_name' end,
                                                             case when p_email is not null then 'signin_email' end,
                                                             case when p_guardians is not null then 'guardians' end], null))));
  return jsonb_build_object('ok', true, 'family', app_private.family_staff_card(f.id, f.academy_id,
    public.actor_role(p_actor) is not distinct from 'super_admin'));
end $$;

create or replace function public.family_staff_link(p_actor uuid, p_family uuid, p_student uuid, p_link boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare f app_private.families;
begin
  perform public.require_staff_actor(p_actor);   -- who acts, first (the row guard and the audit see it)
  f := app_private.family_for_staff(p_actor, p_family);
  perform 1 from app_private.families where id = f.id for update;   -- two unlinks at once never leave a family without a child
  if not exists (select 1 from public.students s where s.id = p_student
                  and (not p_link or s.deleted_at is null)) then
    raise exception 'Student not found.' using errcode = 'P0002';
  end if;
  if p_link then
    if (select count(*) from app_private.family_children where family_id = f.id) >= 8 then
      raise exception 'A family has at most eight students.' using errcode = '22023';
    end if;
    insert into app_private.family_children (family_id, student_id, linked_by) values (f.id, p_student, p_actor)
    on conflict (family_id, student_id) do nothing;
  else
    if exists (select 1 from app_private.family_children where family_id = f.id and student_id = p_student)
       and (select count(*) from app_private.family_children where family_id = f.id) <= 1 then
      raise exception 'A family keeps at least one student. Turn the family off instead.' using errcode = '22023';
    end if;
    delete from app_private.family_children where family_id = f.id and student_id = p_student;
  end if;
  perform app_private.family_staff_log(p_actor, case when p_link then 'family.child_linked' else 'family.child_unlinked' end, f.id,
                                       jsonb_build_object('student_id', p_student));
  return jsonb_build_object('ok', true, 'family', app_private.family_staff_card(f.id, f.academy_id,
    public.actor_role(p_actor) is not distinct from 'super_admin'));
end $$;

/* A new family code (the server makes it and shows it once; this keeps its hash). Every older code of the family stops. */
create or replace function public.family_staff_code(p_actor uuid, p_family uuid, p_code_hash text, p_hint text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare f app_private.families; fs app_private.family_app_settings; v_exp timestamptz;
begin
  perform public.require_staff_actor(p_actor);   -- who acts, first (the row guard and the audit see it)
  f := app_private.family_for_staff(p_actor, p_family);
  select * into f from app_private.families where id = f.id for update;   -- waits for a deletion request being saved
  if f.status is distinct from 'active' then
    raise exception 'Turn the family on first.' using errcode = 'P0001';
  end if;
  if exists (select 1 from app_private.family_deletion_requests r where r.family_id = f.id and r.status = 'open') then
    -- a family signing in again would lose its account without a word when the deletion falls due
    raise exception 'This family asked to delete its account. Choose Keep account first.' using errcode = 'P0001';
  end if;
  select * into fs from app_private.family_app_settings where academy_id = f.academy_id;
  v_exp := now() + make_interval(days => coalesce(fs.code_days, 30));
  update app_private.family_codes set status = 'revoked', revoked_at = now(), revoked_by = p_actor
   where family_id = f.id and status = 'active';
  insert into app_private.family_codes (family_id, code_hash, hint, expires_at, max_uses, created_by)
  values (f.id, p_code_hash, p_hint, v_exp, coalesce(fs.code_max_uses, 10), p_actor);
  perform app_private.family_staff_log(p_actor, 'family.code_issued', f.id, jsonb_build_object('hint', p_hint, 'expires_at', v_exp));
  return jsonb_build_object('ok', true, 'expires_at', v_exp, 'max_uses', coalesce(fs.code_max_uses, 10),
    'family', app_private.family_staff_card(f.id, f.academy_id, public.actor_role(p_actor) is not distinct from 'super_admin'));
end $$;

create or replace function public.family_staff_status(p_actor uuid, p_family uuid, p_active boolean, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare f app_private.families; v_n int := 0;
begin
  perform public.require_staff_actor(p_actor);   -- who acts, first (the row guard and the audit see it)
  f := app_private.family_for_staff(p_actor, p_family);
  if not p_active and nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'Give the reason.' using errcode = '22023';
  end if;
  update app_private.families
     set status = case when p_active then 'active' else 'disabled' end,
         disabled_reason = case when p_active then null else left(btrim(p_reason), 300) end, updated_at = now()
   where id = f.id;
  if not p_active then
    update app_private.family_sessions set revoked_at = now(), revoked_reason = 'family_disabled' where family_id = f.id and revoked_at is null;
    get diagnostics v_n = row_count;
    update app_private.family_codes set status = 'revoked', revoked_at = now(), revoked_by = p_actor where family_id = f.id and status = 'active';
  end if;
  perform app_private.family_staff_log(p_actor, case when p_active then 'family.enabled' else 'family.disabled' end, f.id,
                                       jsonb_build_object('reason', nullif(btrim(coalesce(p_reason, '')), ''), 'sessions_ended', v_n));
  return jsonb_build_object('ok', true, 'sessions_ended', v_n, 'family', app_private.family_staff_card(f.id, f.academy_id,
    public.actor_role(p_actor) is not distinct from 'super_admin'));
end $$;

/* Sign every device of the family out (a lost phone). */
create or replace function public.family_staff_sign_out(p_actor uuid, p_family uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare f app_private.families; v_n int;
begin
  perform public.require_staff_actor(p_actor);   -- who acts, first (the row guard and the audit see it)
  f := app_private.family_for_staff(p_actor, p_family);
  update app_private.family_sessions set revoked_at = now(), revoked_reason = 'staff_signed_out' where family_id = f.id and revoked_at is null;
  get diagnostics v_n = row_count;
  perform app_private.family_staff_log(p_actor, 'family.signed_out_by_staff', f.id, jsonb_build_object('sessions_ended', v_n));
  return jsonb_build_object('ok', true, 'sessions_ended', v_n, 'family', app_private.family_staff_card(f.id, f.academy_id,
    public.actor_role(p_actor) is not distinct from 'super_admin'));
end $$;

/* The app's settings for the academy as the settings form edits them (the defaults where none are saved yet): Super
   Admin only, like the save below. Nothing here is secret (the app shows it to every family), but it is the form's. */
create or replace function public.family_staff_settings_get(p_actor uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare fs app_private.family_app_settings;
begin
  perform public.require_staff_actor(p_actor);
  if public.actor_role(p_actor) is distinct from 'super_admin' then
    raise exception 'Super Admins only.' using errcode = '42501';
  end if;
  select * into fs from app_private.family_app_settings where academy_id = public.default_academy();
  return jsonb_build_object('ok', true, 'settings', jsonb_build_object(
    'enabled', coalesce(fs.enabled, false), 'otp_mode', coalesce(fs.otp_mode, 'when_email'),
    'consent_version', coalesce(fs.consent_version, '2026-12'), 'consent_text', fs.consent_text,
    'city', fs.city, 'quote_text', fs.quote_text, 'quote_author', fs.quote_author,
    'links', coalesce(fs.links, '{}'::jsonb), 'theme', coalesce(fs.theme, '{}'::jsonb),
    'code_days', coalesce(fs.code_days, 30), 'code_max_uses', coalesce(fs.code_max_uses, 10), 'updated_at', fs.updated_at));
end $$;

/* The app's settings for the academy: Super Admin only. */
create or replace function public.family_staff_settings_set(p_actor uuid, p_fields jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_acad uuid; k text;
begin
  perform public.require_staff_actor(p_actor);
  if public.actor_role(p_actor) is distinct from 'super_admin' then
    raise exception 'Super Admins only.' using errcode = '42501';
  end if;
  v_acad := public.default_academy();
  if p_fields is null or jsonb_typeof(p_fields) <> 'object' then
    raise exception 'Nothing to save.' using errcode = '22023';
  end if;
  if p_fields = '{}'::jsonb then
    raise exception 'Nothing to save.' using errcode = '22023';
  end if;
  for k in select jsonb_object_keys(p_fields) loop
    if k not in ('enabled', 'otp_mode', 'consent_version', 'consent_text', 'city', 'quote_text', 'quote_author', 'links', 'theme',
                 'code_days', 'code_max_uses') then
      raise exception 'Unknown setting %.', k using errcode = '22023';
    end if;
  end loop;
  -- the colours become the app's style values and the links its buttons: only #RRGGBB colours and https links
  if p_fields ? 'theme' and (jsonb_typeof(p_fields -> 'theme') <> 'object' or exists (
        select 1 from jsonb_each(p_fields -> 'theme') e
        where e.key not in ('primary', 'primary_dark', 'accent', 'accent_light', 'canvas', 'surface')
           or jsonb_typeof(e.value) <> 'string' or (e.value #>> '{}') !~ '^#[0-9A-Fa-f]{6}$')) then
    raise exception 'Colours are #RRGGBB values for primary, primary_dark, accent, accent_light, canvas and surface.' using errcode = '22023';
  end if;
  if p_fields ? 'links' and (jsonb_typeof(p_fields -> 'links') <> 'object' or exists (
        select 1 from jsonb_each(p_fields -> 'links') e
        where e.key not in ('website', 'instagram', 'facebook', 'youtube', 'linkedin', 'privacy_policy')
           or jsonb_typeof(e.value) <> 'string' or (e.value #>> '{}') !~ '^https://[^\s]+$' or char_length(e.value #>> '{}') > 300)) then
    raise exception 'Links are https:// addresses for website, instagram, facebook, youtube, linkedin or privacy_policy.' using errcode = '22023';
  end if;
  insert into app_private.family_app_settings (academy_id) values (v_acad) on conflict (academy_id) do nothing;
  update app_private.family_app_settings set
    enabled = coalesce((p_fields ->> 'enabled')::boolean, enabled),
    otp_mode = coalesce(p_fields ->> 'otp_mode', otp_mode),
    consent_version = coalesce(p_fields ->> 'consent_version', consent_version),
    consent_text = case when p_fields ? 'consent_text' then nullif(btrim(coalesce(p_fields ->> 'consent_text', '')), '') else consent_text end,
    city = case when p_fields ? 'city' then nullif(btrim(coalesce(p_fields ->> 'city', '')), '') else city end,
    quote_text = case when p_fields ? 'quote_text' then nullif(btrim(coalesce(p_fields ->> 'quote_text', '')), '') else quote_text end,
    quote_author = case when p_fields ? 'quote_author' then nullif(btrim(coalesce(p_fields ->> 'quote_author', '')), '') else quote_author end,
    links = coalesce(p_fields -> 'links', links),
    theme = coalesce(p_fields -> 'theme', theme),
    code_days = coalesce((p_fields ->> 'code_days')::smallint, code_days),
    code_max_uses = coalesce((p_fields ->> 'code_max_uses')::smallint, code_max_uses),
    updated_by = p_actor, updated_at = now()
  where academy_id = v_acad;
  insert into public.audit_logs (actor_user_id, action, target_type, target_id, metadata)
  values (p_actor, 'family.settings_changed', 'academy', v_acad::text,
          jsonb_build_object('module', 'family_app', 'page', 'Family app', 'fields', (select jsonb_agg(k2) from jsonb_object_keys(p_fields) k2)));
  return public.family_staff_settings_get(p_actor);   -- the form shows what was saved without reading again
end $$;

-- ═══ 8. Small helpers ════════════════════════════════════════════════════════════════════════════════════════════════
/* An alert is shown while its child is still the family's and still a current student (one who left disappears with
   their alerts: they come back if the academy reactivates the student). */
create or replace function app_private.family_alert_visible(p_child uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_child is null or exists (select 1 from app_private.family_children fc join public.students s on s.id = fc.student_id
                                     where fc.id = p_child and s.status = 'current' and s.deleted_at is null)
$$;

create or replace function app_private.family_unread(p_family uuid)
returns int language sql stable security definer set search_path = '' as $$
  select count(*)::int from app_private.family_alerts a
  where a.family_id = p_family and a.read_at is null and app_private.family_alert_visible(a.child_id)
$$;

create or replace function app_private.family_date(p text)
returns date language plpgsql immutable set search_path = '' as $$
begin
  if p is null or p !~ '^\d{4}-\d{2}-\d{2}$' then return null; end if;
  return p::date;
exception when others then
  return null;
end $$;

create or replace function app_private.family_notice_json(n app_private.family_notices)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('notice_id', n.id::text, 'child_id', n.child_id::text, 'kind', n.kind,
    'from_date', to_char(n.from_date, 'YYYY-MM-DD'), 'to_date', to_char(n.to_date, 'YYYY-MM-DD'), 'note', n.note,
    'status', n.status, 'staff_reply', n.staff_reply, 'created_at', n.created_at)
$$;

-- ═══ 9. Alerts: written by the events themselves ═════════════════════════════════════════════════════════════════════
-- Each alert row queues one push when the family has a phone that takes pushes (statement level: one query per write).
create or replace function app_private.family_alerts_queue_push()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into app_private.family_push_outbox (alert_id)
  select n.id from new_alerts n
  where exists (select 1 from app_private.family_devices d join app_private.family_sessions x on x.id = d.session_id
                where d.family_id = n.family_id and d.enabled and d.push_token is not null
                  and x.revoked_at is null and x.refresh_expires_at > now())
    and not (n.type = 'syllabus' and exists (select 1 from app_private.family_alerts h
                                             where h.family_id = n.family_id and h.child_id = n.child_id and h.created_at = n.created_at and h.type = 'homework'))   -- (now() is one per transaction)
  on conflict (alert_id) do nothing;
  return null;
end $$;
drop trigger if exists family_alerts_queue_push on app_private.family_alerts;
create trigger family_alerts_queue_push after insert on app_private.family_alerts
  referencing new table as new_alerts for each statement execute function app_private.family_alerts_queue_push();

/* A class approved (pending → approved / partly approved) whose class log has homework: an alert for each family of a
   child in that class. Recent classes only (an approval of an old class tells nothing new), only with the app on. A re-approval never repeats it (the dedupe key). */
create or replace function app_private.family_on_class_approved()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_student uuid; v_day date;
begin
  with req as (
    select n.id, n.class_log_id, n.session_key
    from new_rows n join old_rows o on o.id = n.id
    where o.status = 'pending' and n.status in ('approved', 'partially_approved') and n.class_log_id is not null
      and n.class_date >= public.att_today() - 3),
  hw as (
    select r.*, b.topic from req r join public.batches b on b.id = r.class_log_id
    where b.deleted_at is null and nullif(btrim(coalesce(b.homework, '')), '') is not null),
  kids as (
    select hw.class_log_id, hw.topic, x.student_id from hw join public.attendance_request_students x on x.request_id = hw.id
    union
    select hw.class_log_id, hw.topic, css.student_id from hw
    join public.class_sessions cs on cs.session_key = hw.session_key
    join public.class_session_students css on css.session_id = cs.id)
  insert into app_private.family_alerts (family_id, child_id, type, title, body, screen, target_id, dedupe_key)
  select fc.family_id, fc.id, 'homework', 'New homework',
         left(app_private.family_first_name(s.full_name) || ': ' || coalesce(nullif(btrim(k.topic), ''), 'Homework from today''s class'), 500),
         'homework', k.class_log_id::text, 'hw:' || k.class_log_id || ':' || fc.id
  from kids k
  join public.students s on s.id = k.student_id and s.status = 'current' and s.deleted_at is null
  join app_private.family_children fc on fc.student_id = s.id
  join app_private.families f on f.id = fc.family_id and f.status = 'active'
  join app_private.family_app_settings fs on fs.academy_id = f.academy_id and fs.enabled
  on conflict (family_id, dedupe_key) do nothing;
  -- learned: only the children who were there (their attendance was written just before this), only finished topics
  for v_student, v_day in
    select distinct ar.student_id, n.class_date
    from new_rows n join old_rows o on o.id = n.id
    join public.attendance_records ar on ar.request_id = n.id and ar.status = 'active'
    join app_private.family_children fc on fc.student_id = ar.student_id
    where o.status = 'pending' and n.status in ('approved', 'partially_approved') and n.class_date >= public.att_today() - 3
      and exists (select 1 from public.batch_topics bt join public.batches b on b.id = bt.batch_id and b.deleted_at is null
                  where bt.batch_id = n.class_log_id and bt.finished and bt.topic_id is not null)
  loop
    perform app_private.family_syllabus_alerts(v_student, v_day, true);
  end loop;
  return null;
end $$;
drop trigger if exists family_on_class_approved on public.attendance_requests;
create trigger family_on_class_approved after update on public.attendance_requests
  referencing old table as old_rows new table as new_rows for each statement execute function app_private.family_on_class_approved();

/* A holiday for the academy that is still ahead: one alert per family with a current child it
   touches. Undoing the holiday takes the alert back. */
create or replace function app_private.family_on_holiday()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    delete from app_private.family_alerts a using new_rows n join old_rows o on o.id = n.id
    where o.status = 'applied' and n.status = 'undone' and a.dedupe_key = 'hol:' || n.id;
    return null;
  end if;
  insert into app_private.family_alerts (family_id, child_id, type, title, body, screen, target_id, dedupe_key)
  select distinct on (f.id, h.id) f.id, null::uuid, 'holiday', left('Holiday: ' || h.name, 120),
         case when h.d1 = h.d2 then 'On ' || to_char(h.d1, 'FMDD Mon YYYY')
              else 'From ' || to_char(h.d1, 'FMDD Mon') || ' to ' || to_char(h.d2, 'FMDD Mon YYYY') end,
         'events', h.id::text, 'hol:' || h.id
  from (select n.id, n.name, (select min(d) from unnest(n.dates) d) d1, (select max(d) from unnest(n.dates) d) d2
        from new_rows n where n.status = 'applied' and n.scope = 'academy') h
  join app_private.families f on f.status = 'active'
  join app_private.family_app_settings fs on fs.academy_id = f.academy_id and fs.enabled
  join app_private.family_children fc on fc.family_id = f.id
  join public.students s on s.id = fc.student_id and s.status = 'current' and s.deleted_at is null
  where h.d2 >= public.att_today()
  order by f.id, h.id
  on conflict (family_id, dedupe_key) do nothing;
  return null;
end $$;
drop trigger if exists family_on_holiday_insert on public.holidays;
create trigger family_on_holiday_insert after insert on public.holidays
  referencing new table as new_rows for each statement execute function app_private.family_on_holiday();
drop trigger if exists family_on_holiday_update on public.holidays;
create trigger family_on_holiday_update after update on public.holidays
  referencing old table as old_rows new table as new_rows for each statement execute function app_private.family_on_holiday();

-- ═══ 10. The app's routes ════════════════════════════════════════════════════════════════════════════════════════════
-- The newest first, 30 at a time. Until the consent is given: none (the details of the children wait for it).

-- p_ids: the alerts to mark read (the family's own only), or null with p_all for all of them.
create or replace function public.family_alerts_read(p_access text, p_ids text[], p_all boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb := app_private.family_ctx(p_access); v_fid uuid;
begin
  if not (v ->> 'ok')::boolean then return v; end if;
  v_fid := (v ->> 'family')::uuid;
  if coalesce(p_all, false) then
    update app_private.family_alerts set read_at = now() where family_id = v_fid and read_at is null;
  elsif p_ids is not null then
    if cardinality(p_ids) > 200 then
      return app_private.family_err(400, 'validation', 'Too many alerts at once.');
    end if;
    update app_private.family_alerts set read_at = now()
    where family_id = v_fid and read_at is null and id::text = any (p_ids);
  end if;
  return jsonb_build_object('ok', true, 'unread', app_private.family_unread(v_fid));
end $$;

/* A leave notice (Idempotency-Key: the same key gives back the same notice, never a second one). From today (the
   academy's day) to 90 days ahead; a short break of at most 14 days; a short note is required. */

/* Delete my account. At once: every device signed out, the codes stopped, the push tokens gone. Within 7 days (staff
   may do it sooner, or cancel it on the family's word): the account and everything the app holds about it. */

-- The academy, when its families use the app or still have an account in it (the web deletion form's list; public names only).
create or replace function public.family_public_academies()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('ok', true, 'academies',
    case when exists (select 1 from app_private.family_app_settings fs where fs.enabled) or exists (select 1 from app_private.families)
         then jsonb_build_array(jsonb_build_object('code', public.family_code_prefix(), 'name', app_private.family_academy_name()))
         else '[]'::jsonb end)
$$;

/* The web form. It never tells whether a family exists. Too many (20 a day from one address, which many phones of one
   mobile network share; 200 a day for one academy) says so: a request is never dropped behind a "thank you". */
create or replace function public.family_web_deletion_request(p_academy text, p_name text, p_student text, p_contact text,
                                                              p_message text, p_ip_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_acad uuid; v_id uuid;
begin
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 80 or char_length(btrim(coalesce(p_contact, ''))) not between 3 and 120
     or char_length(coalesce(p_student, '')) > 80 or char_length(coalesce(p_message, '')) > 500 then
    return app_private.family_err(400, 'validation', 'Please fill in your name and a way to reach you (phone or e-mail).');
  end if;
  if p_ip_hash is not null and p_ip_hash !~ '^[0-9a-f]{32}$' then
    return app_private.family_err(400, 'validation', 'Please try again.');
  end if;
  if upper(btrim(coalesce(p_academy, ''))) = public.family_code_prefix()
     and (exists (select 1 from app_private.family_app_settings fs where fs.enabled) or exists (select 1 from app_private.families)) then
    v_acad := public.default_academy();
  end if;
  if v_acad is null then
    return app_private.family_err(400, 'validation', 'Please choose your academy.');
  end if;
  if (p_ip_hash is not null and (select count(*) from app_private.family_web_deletion_requests w
                                 where w.ip_hash = p_ip_hash and w.created_at > now() - interval '1 day') >= 20)
     or (select count(*) from app_private.family_web_deletion_requests w where w.academy_id = v_acad and w.created_at > now() - interval '1 day') >= 200 then
    return app_private.family_err(429, 'rate_limited', 'Too many requests today. Please try again tomorrow, or call the academy.',
                                  jsonb_build_object('retry_after', 3600));
  end if;
  insert into app_private.family_web_deletion_requests (academy_id, requester_name, student_name, contact, message, ip_hash)
  values (v_acad, btrim(p_name), nullif(btrim(coalesce(p_student, '')), ''), btrim(p_contact), nullif(btrim(coalesce(p_message, '')), ''), p_ip_hash)
  returning id into v_id;
  insert into public.audit_logs (actor_user_id, action, target_type, target_id, metadata)
  values (null, 'family.web_deletion_requested', 'academy', v_acad::text,
          jsonb_build_object('module', 'family_app', 'page', 'Family app', 'request_id', v_id));
  return jsonb_build_object('ok', true);
end $$;

-- ═══ 11. Deleting a family (staff, the schedule) ═════════════════════════════════════════════════════════════════════
/* The family row and everything hanging on it (links to the students, guardians, codes, sign-ins, devices, consents,
   alerts, pushes, notices, its deletion requests). The students and their academy records stay. The audit row holds
   ids and counts only. Not copied to app_private.purge_snapshots: a deletion asked for must not be undoable. */
create or replace function app_private.family_delete(p_family uuid, p_actor uuid, p_request uuid, p_by text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_acad uuid; v_kids int;
begin
  select academy_id into v_acad from app_private.families where id = p_family for update;
  if v_acad is null then return; end if;
  select count(*) into v_kids from app_private.family_children where family_id = p_family;
  delete from app_private.families where id = p_family;
  insert into public.audit_logs (actor_user_id, action, target_type, target_id, metadata)
  values (p_actor, 'family.deleted', 'family', p_family::text,
          jsonb_build_object('module', 'family_app', 'page', 'Family app', 'request_id', p_request, 'by', p_by, 'students_unlinked', v_kids));
end $$;

/* Staff: complete the family's deletion request now, or cancel it (the family said so; a reason is required). */
create or replace function public.family_staff_deletion(p_actor uuid, p_family uuid, p_complete boolean, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare f app_private.families; v_req uuid;
begin
  perform public.require_staff_actor(p_actor);   -- who acts, first (the row guard and the audit see it)
  f := app_private.family_for_staff(p_actor, p_family);   -- Admin / Super Admin
  select r.id into v_req from app_private.family_deletion_requests r
  where r.family_id = f.id and r.status = 'open' order by r.created_at desc limit 1 for update;
  if v_req is null then
    raise exception 'This family has not asked to delete its account.' using errcode = 'P0002';
  end if;
  if coalesce(p_complete, false) then
    perform app_private.family_delete(f.id, p_actor, v_req, 'staff');
    return jsonb_build_object('ok', true, 'deleted', true, 'family', null);
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Give the reason (for example: the family asked to keep the account).' using errcode = '22023';
  end if;
  update app_private.family_deletion_requests set status = 'cancelled', handled_by = p_actor, handled_at = now(),
         handled_note = left(btrim(p_reason), 300)
  where id = v_req;
  perform app_private.family_staff_log(p_actor, 'family.deletion_cancelled', f.id, jsonb_build_object('request_id', v_req));
  return jsonb_build_object('ok', true, 'deleted', false,
    'family', app_private.family_staff_card(f.id, f.academy_id, public.actor_role(p_actor) is not distinct from 'super_admin'));
end $$;

/* Staff (Super Admin): the web form's requests, and closing one. */
create or replace function public.family_web_deletions_staff(p_actor uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_acad uuid;
begin
  perform public.require_staff_actor(p_actor);
  if public.actor_role(p_actor) is distinct from 'super_admin' then
    raise exception 'Super Admins only.' using errcode = '42501';
  end if;
  v_acad := public.default_academy();
  return jsonb_build_object('ok', true, 'requests', (
    select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'requester_name', w.requester_name, 'student_name', w.student_name,
                                                 'contact', w.contact, 'message', w.message, 'status', w.status, 'created_at', w.created_at,
                                                 'handled_at', w.handled_at, 'handled_note', w.handled_note)
                              order by (w.status = 'open') desc, w.created_at desc), '[]'::jsonb)
    from (select * from app_private.family_web_deletion_requests x
          where x.academy_id = v_acad and (x.status = 'open' or x.handled_at > now() - interval '30 days')
          order by (x.status = 'open') desc, x.created_at desc limit 200) w));
end $$;

/* Done with a family: that family is deleted here, in the same transaction (the academy checked who asked). Done without
   one needs a note (no such family, or already deleted). Rejected needs the reason. */
create or replace function public.family_web_deletion_handle(p_actor uuid, p_request uuid, p_status text, p_note text, p_family uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_acad uuid; v_id uuid; f app_private.families;
begin
  perform public.require_staff_actor(p_actor);
  if public.actor_role(p_actor) is distinct from 'super_admin' then
    raise exception 'Super Admins only.' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('done', 'rejected') then
    raise exception 'Mark it done (the family was deleted) or rejected (with the reason).' using errcode = '22023';
  end if;
  if p_status = 'rejected' and p_family is not null then
    raise exception 'A rejected request deletes no family.' using errcode = '22023';
  end if;
  if p_family is null and char_length(btrim(coalesce(p_note, ''))) < 3 then
    raise exception 'Give the reason.' using errcode = '22023';
  end if;
  v_acad := public.default_academy();
  update app_private.family_web_deletion_requests set status = p_status, handled_by = p_actor, handled_at = now(),
         handled_note = nullif(left(btrim(coalesce(p_note, '')), 300), '')
  where id = p_request and academy_id = v_acad and status = 'open'
  returning id into v_id;
  if v_id is null then
    raise exception 'Request not found, or already handled.' using errcode = 'P0002';
  end if;
  if p_family is not null then
    f := app_private.family_for_staff(p_actor, p_family);   -- the actor's academy only
    perform app_private.family_delete(f.id, p_actor, v_id, 'web_request');
  end if;
  insert into public.audit_logs (actor_user_id, action, target_type, target_id, metadata)
  values (p_actor, 'family.web_deletion_' || p_status, 'academy', v_acad::text,
          jsonb_build_object('module', 'family_app', 'page', 'Family app', 'request_id', v_id, 'family_deleted', p_family is not null));
  return jsonb_build_object('ok', true, 'family_deleted', p_family is not null);
end $$;

-- ═══ 12. Leave notices and messages: staff ═══════════════════════════════════════════════════════════════════════════
/* Admins and Super Admins (no contact data here, so no Contacts lock). p_scope: open (sent or seen) or recent (the last 90 days). */
create or replace function public.family_notices_staff(p_actor uuid, p_scope text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff_actor(p_actor);
  return jsonb_build_object('ok', true, 'notices', (
    select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'from_date', n.from_date, 'to_date', n.to_date, 'note', n.note,
                                                 'status', n.status, 'staff_reply', n.staff_reply, 'created_at', n.created_at, 'handled_at', n.handled_at,
                                                 'student_id', s.id, 'student_name', s.full_name, 'student_code', s.student_code,
                                                 'student_status', s.status, 'family', f.display_name)
                              order by (n.status in ('sent', 'seen')) desc, n.from_date, n.created_at), '[]'::jsonb)
    from (select x.*
          from app_private.family_notices x
          where (case when p_scope = 'recent' then x.created_at > now() - interval '90 days' else x.status in ('sent', 'seen') end)
          order by x.created_at desc limit 300) n
    join public.students s on s.id = n.student_id
    join app_private.families f on f.id = n.family_id));
end $$;

/* seen, accept or decline (with an optional reply: the family sees it). A decision is final; accept / decline tells the
   family (an alert). */
create or replace function public.family_notice_answer(p_actor uuid, p_notice uuid, p_action text, p_reply text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n app_private.family_notices; v_status text; v_reply text := nullif(left(btrim(coalesce(p_reply, '')), 300), ''); s public.students;
begin
  perform public.require_staff_actor(p_actor);
  select * into n from app_private.family_notices where id = p_notice for update;
  select * into s from public.students where id = n.student_id;
  if n.id is null then
    raise exception 'Notice not found.' using errcode = 'P0002';
  end if;
  v_status := case p_action when 'seen' then 'seen' when 'accept' then 'accepted' when 'decline' then 'declined' end;
  if v_status is null then
    raise exception 'Mark it seen, accept or decline.' using errcode = '22023';
  end if;
  if n.status in ('accepted', 'declined') then
    raise exception 'This notice was already answered.' using errcode = 'P0001';   -- (23505 would lose the text on the way)
  end if;
  if v_status = 'seen' and n.status = 'seen' then
    return jsonb_build_object('ok', true, 'notice_id', n.id, 'status', n.status);
  end if;
  update app_private.family_notices set status = v_status, handled_by = p_actor, handled_at = now(),
         staff_reply = case when v_status = 'seen' then staff_reply else v_reply end
  where id = n.id;
  if v_status in ('accepted', 'declined') then
    insert into app_private.family_alerts (family_id, child_id, type, title, body, screen, target_id, dedupe_key)
    values (n.family_id, n.child_id, 'notice_update', case when v_status = 'accepted' then 'Leave notice accepted' else 'Leave notice declined' end,
            left(app_private.family_first_name(s.full_name) || ', '
                 || case when n.from_date = n.to_date then to_char(n.from_date, 'FMDD Mon') else to_char(n.from_date, 'FMDD Mon') || ' to ' || to_char(n.to_date, 'FMDD Mon') end
                 || coalesce(': ' || v_reply, ''), 500),
            'notices', n.id::text, 'ntc:' || n.id || ':' || v_status)
    on conflict (family_id, dedupe_key) do nothing;
  end if;
  insert into public.audit_logs (actor_user_id, action, target_type, target_id, metadata)
  values (p_actor, 'family.notice_' || v_status, 'family', n.family_id::text,
          jsonb_build_object('module', 'family_app', 'page', 'Family notices', 'notice_id', n.id, 'student_id', n.student_id));
  return jsonb_build_object('ok', true, 'notice_id', n.id, 'status', v_status, 'staff_reply', case when v_status = 'seen' then n.staff_reply else v_reply end);
end $$;

/* A message from the academy to every family with a current student (an alert each, a push where it can go). */
create or replace function public.family_message_send(p_actor uuid, p_title text, p_body text, p_key uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid := p_key; v_n int; v_title text := btrim(coalesce(p_title, '')); v_body text := btrim(coalesce(p_body, ''));
begin
  perform public.require_staff_actor(p_actor);
  if char_length(v_title) not between 3 and 120 or char_length(v_body) not between 1 and 500 then
    raise exception 'A title (3–120 characters) and a message (up to 500) are needed.' using errcode = '22023';
  end if;
  if p_key is null then
    raise exception 'The message key is missing.' using errcode = '22023';
  end if;
  -- the same message again (its answer got lost on the way): already sent, nobody gets it twice
  perform pg_advisory_xact_lock(hashtextextended('family_message:' || p_key, 0));
  select count(*) into v_n from app_private.family_alerts a join app_private.families f on f.id = a.family_id
   where a.dedupe_key = 'msg:' || v_id and f.academy_id = public.default_academy();
  if v_n > 0 then
    return jsonb_build_object('ok', true, 'families', v_n);
  end if;
  insert into app_private.family_alerts (family_id, child_id, type, title, body, screen, target_id, dedupe_key)
  select distinct f.id, null::uuid, 'general', v_title, v_body, 'home', null::text, 'msg:' || v_id
  from app_private.families f
  join app_private.family_app_settings fs on fs.academy_id = f.academy_id and fs.enabled
  join app_private.family_children fc on fc.family_id = f.id
  join public.students s on s.id = fc.student_id and s.status = 'current' and s.deleted_at is null
  where f.status = 'active' and f.academy_id = public.default_academy()
  on conflict (family_id, dedupe_key) do nothing;
  get diagnostics v_n = row_count;
  insert into public.audit_logs (actor_user_id, action, target_type, target_id, metadata)
  values (p_actor, 'family.message_sent', 'academy', public.default_academy()::text,
          jsonb_build_object('module', 'family_app', 'page', 'Family notices', 'message_id', v_id, 'families', v_n));
  return jsonb_build_object('ok', true, 'families', v_n);
end $$;

-- ═══ 13. The server's workers (the secret key only) ══════════════════════════════════════════════════════════════════
/* Claim the pushes that are due (other workers skip them), each with the phones to send to. A claimed row is moved on
   (1, 2, 4 … 60 minutes) so a worker that dies never loses it. Nobody to send to (signed out, turned off, the child
   left): an empty list, and the worker reports it done. */
create or replace function public.family_push_claim(p_limit int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  with due as (
    select o.id from app_private.family_push_outbox o
    where o.sent_at is null and o.next_at <= now() and o.attempts < 5
    order by o.next_at, o.id
    limit greatest(1, least(coalesce(p_limit, 100), 500))
    for update skip locked),
  bumped as (
    update app_private.family_push_outbox o
       set attempts = o.attempts + 1, next_at = now() + make_interval(mins => least(60, 1 << least(o.attempts, 6)::int))
    from due where o.id = due.id
    returning o.id, o.alert_id, o.attempts, o.retry_tokens)
  select coalesce(jsonb_agg(jsonb_build_object(
           'outbox_id', b.id, 'attempt', b.attempts, 'type', a.type, 'screen', a.screen, 'target_id', a.target_id,
           'child_id', a.child_id, 'alert_id', a.id, 'academy', app_private.family_academy_name(),
           'unread', app_private.family_unread(f.id),
           'tokens', (select coalesce(jsonb_agg(jsonb_build_object('token', d.push_token, 'platform', d.platform)), '[]'::jsonb)
                      from app_private.family_devices d join app_private.family_sessions x on x.id = d.session_id
                      where d.family_id = f.id and d.enabled and d.push_token is not null and x.revoked_at is null
                        and (b.retry_tokens is null or d.push_token = any (b.retry_tokens))   -- a phone that has it is not sent it again
                        and x.refresh_expires_at > now() and f.status = 'active' and app_private.family_alert_visible(a.child_id)
                        and a.read_at is null and a.created_at > now() - interval '1 day')   -- read already, or old news: no push
         ) order by b.id), '[]'::jsonb)
    into v
  from bumped b join app_private.family_alerts a on a.id = b.alert_id join app_private.families f on f.id = a.family_id;
  return jsonb_build_object('ok', true, 'items', v);
end $$;

/* The worker's report: [{outbox_id, sent, error?, dead_tokens?, retry_tokens?}]: retry_tokens are the phones still to try. A token Firebase calls unregistered is removed. */
create or replace function public.family_push_done(p_results jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb; v_dead text[]; v_id bigint;
begin
  if jsonb_typeof(p_results) is distinct from 'array' or jsonb_array_length(p_results) > 500 then
    raise exception 'A list of at most 500 results.' using errcode = '22023';
  end if;
  for r in select x from jsonb_array_elements(p_results) x loop
    v_id := (r ->> 'outbox_id')::bigint;
    if coalesce((r ->> 'sent')::boolean, false) then
      update app_private.family_push_outbox set sent_at = now(), last_error = null where id = v_id and sent_at is null;
    else
      update app_private.family_push_outbox
         set last_error = left(coalesce(r ->> 'error', 'Not sent.'), 300), sent_at = case when attempts >= 5 then now() end,
             retry_tokens = case when jsonb_typeof(r -> 'retry_tokens') = 'array' then array(select jsonb_array_elements_text(r -> 'retry_tokens')) else retry_tokens end
      where id = v_id and sent_at is null;
    end if;
    select array_agg(t) into v_dead from jsonb_array_elements_text(coalesce(r -> 'dead_tokens', '[]'::jsonb)) t;
    if v_dead is not null then
      update app_private.family_devices set push_token = null, enabled = false, updated_at = now() where push_token = any (v_dead);
    end if;
  end loop;
  return jsonb_build_object('ok', true);
end $$;

/* About once an hour while the server is in use: the deletions that are due; alerts older than 180 days; pushes sent more than 7 days ago; web
   requests closed more than 90 days ago. */
create or replace function public.family_maintenance()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r record; v_del int := 0; v_alerts int; v_pushes int; v_web int;
begin
  for r in select d.id, d.family_id from app_private.family_deletion_requests d
           where d.status = 'open' and d.due_at <= now() order by d.due_at for update skip locked loop
    perform app_private.family_delete(r.family_id, null, r.id, 'schedule');
    v_del := v_del + 1;
  end loop;
  delete from app_private.family_alerts where created_at < now() - interval '180 days';
  get diagnostics v_alerts = row_count;
  -- never sent (pushes were off, or a worker died on its last try): closed, so turning pushes on sends no old news
  update app_private.family_push_outbox set sent_at = now(), last_error = coalesce(last_error, 'Too old.')
   where sent_at is null and (created_at < now() - interval '1 day' or (attempts >= 5 and next_at <= now()));
  delete from app_private.family_push_outbox where sent_at < now() - interval '7 days';
  get diagnostics v_pushes = row_count;
  delete from app_private.family_web_deletion_requests where status <> 'open' and handled_at < now() - interval '90 days';
  get diagnostics v_web = row_count;
  return jsonb_build_object('ok', true, 'families_deleted', v_del, 'alerts_removed', v_alerts, 'pushes_removed', v_pushes, 'web_requests_removed', v_web);
end $$;

/* Staff: the first login of one student: a family of their own, named after them, and its code. */
create or replace function public.family_staff_login(p_actor uuid, p_student uuid, p_display_name text, p_code_hash text, p_hint text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_made jsonb;
begin
  perform public.require_staff_actor(p_actor);   -- who acts, first (the row guard and the audit see it)
  perform 1 from public.students s
   where s.id = p_student and s.deleted_at is null and s.status = 'current'
   for no key update;                            -- one login at a time for this student
  if not found then
    raise exception 'Student not found.' using errcode = 'P0002';
  end if;
  if exists (select 1 from app_private.family_children fc where fc.student_id = p_student) then
    return app_private.family_err(409, 'login_exists', 'This student already has a login. The list is up to date again now.');
  end if;
  v_made := public.family_staff_create(p_actor, p_display_name, null, array[p_student], null);
  return public.family_staff_code(p_actor, (v_made ->> 'id')::uuid, p_code_hash, p_hint) || jsonb_build_object('id', v_made ->> 'id');
end $$;

/* Staff: a new code, only while the family's working code is still the one on the caller's screen (null: none). */
create or replace function public.family_staff_code_replace(p_actor uuid, p_family uuid, p_code_hash text, p_hint text, p_seen text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare f app_private.families; v_now text;
begin
  perform public.require_staff_actor(p_actor);   -- who acts, first
  f := app_private.family_for_staff(p_actor, p_family);
  perform 1 from app_private.families where id = f.id for update;
  select c.hint into v_now from app_private.family_codes c
   where c.family_id = f.id and c.status = 'active' and c.expires_at > now() and c.uses < c.max_uses order by c.created_at desc limit 1;
  if v_now is distinct from nullif(p_seen, '') and v_now is not null then
    return app_private.family_err(409, 'code_changed', 'Somebody made a new code for this family meanwhile. It still works. The list is up to date again now.');
  end if;
  return public.family_staff_code(p_actor, p_family, p_code_hash, p_hint);
end $$;

-- ═══ 14. Who gets an alert ═══════════════════════════════════════════════════════════════════════════════════════════
/* The children among these students whose family uses the app now: a current student, the family on, the app on for its
   academy (the same rule as every other alert). */
create or replace function app_private.family_children_of(p_students uuid[])
returns table (family_id uuid, child_id uuid, student_id uuid, first_name text, level smallint)
language sql stable security definer set search_path = '' as $$
  select fc.family_id, fc.id, s.id, app_private.family_first_name(s.full_name), s.level
  from public.students s
  join app_private.family_children fc on fc.student_id = s.id
  join app_private.families f on f.id = fc.family_id and f.status = 'active'
  join app_private.family_app_settings fs on fs.academy_id = f.academy_id and fs.enabled
  where s.id = any (p_students) and s.status = 'current' and s.deleted_at is null
$$;

-- ═══ 15. Syllabus progress ═══════════════════════════════════════════════════════════════════════════════════════════
/* What the child learned, from the portal's own evidence (approved classes and "Mark as learned"): for each day the topics
   whose first "learned" is that day, at the level the child had then (on the day of a new level: the old one too). One
   alert a day, written for the day of the event only (p_day; older than 3 days is old news). The alerts from that day on
   are corrected: written again when their list changed, gone when nothing is left. p_new = false (an undo): only that. */
create or replace function app_private.family_syllabus_alerts(p_student uuid, p_day date, p_new boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_recent date := public.att_today() - 3; v_since date := least(p_day, public.att_today() - 3); v_want jsonb; v_tries int := 0;
begin
  if not exists (select 1 from app_private.family_children_of(array[p_student])) then return; end if;
  -- Two approvals for one child at the same moment: one at a time, so that neither overwrites the other's topic. It asks
  -- again for a third of a second and never waits in the lock's queue: an approval must not fail (deadlock) for an alert.
  while not pg_try_advisory_xact_lock(hashtextextended('family_syllabus:' || p_student::text, 0)) loop
    v_tries := v_tries + 1;
    if v_tries > 10 then return; end if;
    perform pg_sleep(0.03);
  end loop;
  with done as (
    select distinct on (e.topic_id) e.topic_id, e.on_date as day, e.level_then
    from public.syllabus_evidence(p_student) e
    where e.state = 'done' and e.topic_id is not null and not e.is_other and not e.removed
    order by e.topic_id, e.on_date)
  select coalesce(jsonb_object_agg(x.day, x.names), '{}'::jsonb) into v_want
  from (select to_char(d.day, 'YYYY-MM-DD') as day, jsonb_agg(t.name order by t.level_number, t.position) as names
        from done d join public.curriculum_topics t on t.id = d.topic_id
        where d.day >= v_since and t.level_number in (d.level_then, public.student_level_on(p_student, d.day - 1))
          and t.deleted_at is null and not t.is_other
        group by d.day) x;
  delete from app_private.family_alerts a using app_private.family_children fc
   where fc.student_id = p_student and a.child_id = fc.id and a.type = 'syllabus' and a.dedupe_key ~ '^syl:'
     and split_part(a.dedupe_key, ':', 2) >= to_char(v_since, 'YYYY-MM-DD') and not (v_want ? split_part(a.dedupe_key, ':', 2));
  insert into app_private.family_alerts as a (family_id, child_id, type, title, body, screen, dedupe_key)
  select k.family_id, k.child_id, 'syllabus',
         case jsonb_array_length(w.names) when 1 then 'New topic learned' else jsonb_array_length(w.names) || ' new topics learned' end,
         left(k.first_name || ': ' || (select string_agg(n, ', ' order by o) from jsonb_array_elements_text(w.names) with ordinality x(n, o)), 500),
         'homework', 'syl:' || w.day || ':' || k.child_id
  from jsonb_each(v_want) w(day, names) cross join app_private.family_children_of(array[p_student]) k
  where (p_new and w.day = to_char(p_day, 'YYYY-MM-DD') and p_day >= v_recent)
     or exists (select 1 from app_private.family_alerts o where o.family_id = k.family_id and o.dedupe_key = 'syl:' || w.day || ':' || k.child_id)
  on conflict (family_id, dedupe_key) do update
     set title = excluded.title, body = excluded.body,
         -- one more topic: unread and on top again (no second push: that goes with the first writing only)
         read_at = case when p_new and char_length(excluded.body) > char_length(a.body) then null else a.read_at end,
         created_at = case when p_new and char_length(excluded.body) > char_length(a.body) then now() else a.created_at end
   where a.body is distinct from excluded.body;
end $$;

/* The day the student stepped up to the level they have now, or null when the last step went down. A level that was changed
   again within a day was a correction and does not count: neither as a step, nor as an interruption of the level before. */
create or replace function app_private.family_level_up(p_student uuid)
returns date language sql stable security definer set search_path = '' as $$
  with x as (
    select h.id, h.level, h.from_date, h.created_at, lead(h.created_at) over (order by h.id) as next_at
    from public.student_level_history h where h.student_id = p_student),
  settled as (
    select x.id, x.level, x.from_date, lag(x.level) over (order by x.id) as was
    from x where x.next_at is null or x.next_at > x.created_at + interval '1 day')
  select case when c.level > c.was then c.from_date end
  from (select * from settled s where s.was is distinct from s.level order by s.id desc limit 1) c
$$;

/* An attendance taken back (reversed, corrected), however old the class is: the child did not learn it there after all. */
create or replace function app_private.family_on_attendance_reversed()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_student uuid; v_day date;
begin
  for v_student, v_day in
    select n.student_id, min(n.class_date) from new_rows n join old_rows o on o.id = n.id
    join app_private.family_children fc on fc.student_id = n.student_id
    where o.status = 'active' and n.status <> 'active' and n.request_id is not null
    group by n.student_id
  loop
    perform app_private.family_syllabus_alerts(v_student, v_day, false);
  end loop;
  return null;
end $$;
drop trigger if exists family_on_attendance_reversed on public.attendance_records;
create trigger family_on_attendance_reversed after update on public.attendance_records
  referencing old table as old_rows new table as new_rows for each statement execute function app_private.family_on_attendance_reversed();

/* "Mark as learned" on the Student Profile, and its undo. */
create or replace function app_private.family_on_topic_mark()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not new.is_other and (new.undone_at is not null or new.marked_on >= public.att_today() - 3) then
    perform app_private.family_syllabus_alerts(new.student_id, new.marked_on, new.undone_at is null);
  end if;
  return null;
end $$;
drop trigger if exists family_on_topic_mark on public.student_topic_marks;
create trigger family_on_topic_mark after insert or update of undone_at on public.student_topic_marks
  for each row execute function app_private.family_on_topic_mark();

/* A new level (the level history gets a row for every change). A step back takes the alert of the higher level away, and a
   correction within a day the alert of the wrong level. */
create or replace function app_private.family_on_level_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from app_private.family_alerts a using app_private.family_children fc
   where fc.student_id = new.student_id and a.child_id = fc.id and a.type = 'syllabus'
     and case when a.dedupe_key ~ '^lvl:\d+:' then split_part(a.dedupe_key, ':', 2)::int > new.level
                or (split_part(a.dedupe_key, ':', 2)::int <> new.level and a.created_at > now() - interval '1 day') else false end;
  if app_private.family_level_up(new.student_id) = new.from_date then   -- (a level put back is no news)
    insert into app_private.family_alerts (family_id, child_id, type, title, body, screen, dedupe_key)
    select k.family_id, k.child_id, 'syllabus', 'New level',
           left(k.first_name || ' is now in ' || app_private.family_level_name(new.level) || '.', 500), 'homework', 'lvl:' || new.level || ':' || k.child_id
    from app_private.family_children_of(array[new.student_id]) k
    on conflict (family_id, dedupe_key) do nothing;
  end if;
  return null;
end $$;
drop trigger if exists family_on_level_change on public.student_level_history;
create trigger family_on_level_change after insert on public.student_level_history
  for each row when (new.source = 'change') execute function app_private.family_on_level_change();

-- ═══ 16. The academy's own tournaments ═══════════════════════════════════════════════════════════════════════════════
/* An alert for each child on the published list of these tournaments (Tournaments page), today or later: what GET /events
   shows. A child taken off the list loses the alert, and so does everybody when the class is cancelled (a holiday) or the
   tournament undone. Another time or title: the alert says so, unread again. A tournament that is over keeps its alerts. */
create or replace function app_private.family_tournament_alerts(p_tournaments uuid[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  with plays as (
    select distinct on (t.id, css.student_id) t.id as tournament_id, btrim(t.title) as title, css.student_id, cs.class_date, cs.start_time
    from public.tournaments t
    cross join lateral jsonb_array_elements(t.groups) g
    join public.class_sessions cs on cs.session_key = g ->> 'session_key' and cs.class_date = t.tournament_date
     and cs.kind = 'tournament' and cs.status = 'scheduled'
    join public.class_session_students css on css.session_id = cs.id
    where t.id = any (p_tournaments) and t.status = 'applied' and t.tournament_date >= public.att_today()
    order by t.id, css.student_id, cs.start_time),
  gone as (
    delete from app_private.family_alerts a
    where a.type = 'tournament' and a.target_id = any (array(select x::text from unnest(p_tournaments) x))
      and not exists (select 1 from public.tournaments o where o.id = any (p_tournaments) and o.id::text = a.target_id
                      and o.status = 'applied' and o.tournament_date < public.att_today())
      and not exists (select 1 from plays p join app_private.family_children fc on fc.student_id = p.student_id
                      where fc.id = a.child_id and p.tournament_id::text = a.target_id))
  insert into app_private.family_alerts as a (family_id, child_id, type, title, body, screen, target_id, dedupe_key)
  select k.family_id, k.child_id, 'tournament',
         left(case when p.title ~* 'tournament' then p.title else 'Tournament: ' || p.title end, 120),
         left(k.first_name || ' plays on ' || to_char(p.class_date, 'FMDay, FMDD Mon YYYY') || ' at ' || to_char(p.start_time, 'FMHH12:MI AM') || '.', 500),
         'events', p.tournament_id::text, 'trn:' || p.tournament_id || ':' || k.child_id
  from plays p join app_private.family_children_of(array(select student_id from plays)) k on k.student_id = p.student_id
  on conflict (family_id, dedupe_key) do update set title = excluded.title, body = excluded.body, read_at = null, created_at = now()
   where (a.title, a.body) is distinct from (excluded.title, excluded.body);
end $$;

/* A published class gets its students (publishing a month, or the re-publish after a change). Leaves at once unless the
   class belongs to one of the academy's own tournaments. */
create or replace function app_private.family_on_roster()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v uuid[];
begin
  select array_agg(distinct t.id) into v
  from (select distinct n.session_id from new_rows n) x
  join public.class_sessions cs on cs.id = x.session_id and cs.kind = 'tournament' and cs.status = 'scheduled'
  join public.tournaments t on t.status = 'applied' and t.tournament_date = cs.class_date
   and exists (select 1 from jsonb_array_elements(t.groups) g where g ->> 'session_key' = cs.session_key);
  if v is not null then perform app_private.family_tournament_alerts(v); end if;
  return null;
end $$;
drop trigger if exists family_on_roster on public.class_session_students;
create trigger family_on_roster after insert on public.class_session_students
  referencing new table as new_rows for each statement execute function app_private.family_on_roster();

/* The class of a tournament gets another time or day, or is cancelled (or back on): its list of students stays, so the
   trigger above hears nothing. Only for tournament classes: publishing a month costs the other classes nothing. */
create or replace function app_private.family_on_tournament_class()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v uuid[];
begin
  select array_agg(t.id) into v from public.tournaments t
  where t.status = 'applied' and t.tournament_date in (old.class_date, new.class_date)
    and exists (select 1 from jsonb_array_elements(t.groups) g where g ->> 'session_key' = new.session_key);
  if v is not null then perform app_private.family_tournament_alerts(v); end if;
  return null;
end $$;
drop trigger if exists family_on_tournament_class on public.class_sessions;
create trigger family_on_tournament_class after update on public.class_sessions for each row
  when ((old.kind = 'tournament' or new.kind = 'tournament')
        and (old.class_date, old.start_time, old.status, old.kind) is distinct from (new.class_date, new.start_time, new.status, new.kind))
  execute function app_private.family_on_tournament_class();

/* The tournament itself: written after its class was published, changed, or undone. */
create or replace function app_private.family_on_tournament()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v uuid[];
begin
  if tg_op = 'UPDATE' then
    select array_agg(n.id) into v from new_rows n join old_rows o on o.id = n.id 
    where o.status = 'applied' and (o.status, o.title, o.tournament_date, o.groups) is distinct from (n.status, n.title, n.tournament_date, n.groups);
  else
    select array_agg(n.id) into v from new_rows n where n.status = 'applied';
  end if;
  if v is not null then perform app_private.family_tournament_alerts(v); end if;   -- undone: nobody plays, so the alerts go
  return null;
end $$;
drop trigger if exists family_on_tournament_insert on public.tournaments;
create trigger family_on_tournament_insert after insert on public.tournaments
  referencing new table as new_rows for each statement execute function app_private.family_on_tournament();
drop trigger if exists family_on_tournament_update on public.tournaments;
create trigger family_on_tournament_update after update on public.tournaments
  referencing old table as old_rows new table as new_rows for each statement execute function app_private.family_on_tournament();

-- ═══ 17. Highlights ══════════════════════════════════════════════════════════════════════════════════════════════════
/* The child's own good news of the last 60 days, the newest first, three at most: a place among the first ten or an
   award at an outside tournament (the results the app's Achievements show: never the notes or the evidence), and a new
   level. "picture" names one of the server's drawings (server/family/highlights.ts). */
create or replace function app_private.family_highlights(p_student uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with today as (select public.att_today() as d),
  h as (
    select 'res_' || tr.id as id, tr.tournament_date as day,
           case when tr.position <= 10 then app_private.family_ordinal(tr.position) || ' place'
                when 'trophy' = any (tr.awards) then 'Trophy' when 'medal' = any (tr.awards) then 'Medal' else 'Certificate' end as title,
           coalesce(nullif(btrim(tr.tournament_name), ''), 'Tournament') as line,
           case when tr.position = 1 or 'trophy' = any (tr.awards) then 'trophy'
                when tr.position <= 3 or 'medal' = any (tr.awards) then 'medal' else 'certificate' end as picture
    from public.tournament_records tr, today
    where tr.student_id = p_student and tr.deleted_at is null and tr.category in ('district', 'state', 'fide') and tr.session_id is null
      and tr.tournament_date between today.d - 60 and today.d and (tr.position <= 10 or cardinality(tr.awards) > 0)
    union all
    select 'lvl_' || s.level || '_' || u.day, u.day, app_private.family_level_name(s.level) || ' reached', 'Since', 'level'
    from public.students s cross join lateral (select app_private.family_level_up(s.id) as day) u, today
    where s.id = p_student and u.day between today.d - 60 and today.d)
  select coalesce(jsonb_agg(jsonb_build_object('highlight_id', x.id, 'title', x.title,
                    'subtitle', x.line || case when x.picture = 'level' then ' ' else ', ' end || to_char(x.day, 'FMDD Mon YYYY'),
                    'date', to_char(x.day, 'YYYY-MM-DD'), 'picture', x.picture) order by x.day desc, x.id), '[]'::jsonb)
  from (select * from h order by h.day desc, h.id limit 3) x
$$;

-- ═══ 18. The Audit page: the family app's lines are under People ═══════════════════════════════════════════════════
/* As in 20261127020000_audit_unified.sql, with one line more (family_app). */
create or replace function public.audit_module(p_action text, p_meta jsonb)
returns text language sql immutable set search_path = '' as $$
  select case
    when lower(coalesce(p_meta ->> 'module', '')) in ('today', 'schedule', 'people', 'attendance', 'fees', 'records', 'contacts',
                                                     'action_center', 'academy_config', 'security') then lower(p_meta ->> 'module')
    when lower(coalesce(p_meta ->> 'module', '')) in ('academy', 'settings', 'curriculum') then 'academy_config'
    when lower(coalesce(p_meta ->> 'module', '')) = 'family_app' then 'people'
    when p_action = 'settings.change_delete_pin' then 'security'
    else case split_part(coalesce(p_action, ''), '.', 1)
      when 'student' then 'people' when 'coach' then 'people' when 'account' then 'people' when 'demo' then 'people'
      when 'fide' then 'people' when 'request' then coalesce(nullif(p_meta ->> 'module', ''), 'today')
      when 'scheduler' then 'schedule' when 'schedule' then 'schedule' when 'month_end' then 'schedule'
      when 'holiday' then 'schedule' when 'tournament' then 'schedule'
      when 'change_set' then 'action_center' when 'ticket' then 'action_center' when 'absence' then 'action_center'
      when 'tournament_record' then 'records' when 'records' then 'records'
      when 'contact' then 'contacts' when 'contacts' then 'contacts'
      when 'security' then 'security'
      when 'academy_config' then 'academy_config' when 'settings' then 'academy_config' when 'curriculum' then 'academy_config'
      when 'export' then 'academy_config'
      when 'quota' then 'attendance' when 'attendance' then 'attendance'
      when 'fee' then 'fees'
      else 'today' end
  end
$$;

-- ═══ 19. Who may call what: the server's secret key only ═════════════════════════════════════════════════════════════
-- The tables: nobody but the functions above. The functions: every one whose name starts with family_ (also a later file's), found by
-- name, so that a changed list of arguments can never leave one open.
do $$
declare t text; f record;
begin
  foreach t in array array['family_app_settings', 'families', 'family_children', 'family_guardians',
                           'family_codes', 'family_challenges', 'family_sessions', 'family_devices',
                           'family_consents', 'family_deletion_requests', 'family_signin_failures', 'family_alerts',
                           'family_push_outbox', 'family_notices', 'family_web_deletion_requests'] loop
    execute format('alter table app_private.%I enable row level security', t);
    execute format('alter table app_private.%I force row level security', t);
    execute format('revoke all on app_private.%I from public, anon, authenticated', t);
  end loop;
  for f in select p.oid::regprocedure as sig, n.nspname as sch from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('app_private', 'public') and p.proname like 'family\_%' loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if f.sch = 'public' and exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', f.sig);
    end if;
  end loop;
end $$;
