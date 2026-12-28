-- Academy achievements (Bathri 2026-12-28, first built for the Multi-Branch product): news with a picture for the families in
-- the app: for the whole academy (Super Admin) or for chosen students (Admin too). Needs 20261231254000_family_app.sql.
-- The picture files are in the private bucket academy-achievements; a family gets a signed address that the server checks again
-- on every use. A post with a picture or a linked student is published only when the parents' permission is recorded.
-- Safe to run more than once.

-- ═══ 1. Tables ═══════════════════════════════════════════════════════════════════════════════════════════════════════
create table if not exists app_private.family_posts (
  id            uuid primary key,   -- chosen by the screen: the same new post sent twice is one post
  academy_id    uuid not null references public.academies(id) on delete cascade,
  title         text not null check (char_length(title) between 3 and 100),
  summary       text not null default '' check (char_length(summary) <= 200),
  details       text not null default '' check (char_length(details) <= 4000),
  category      text not null check (category in ('tournament_winner', 'student_achievement', 'academy_milestone', 'championship',
                                                  'international_recognition', 'coach_achievement', 'special_recognition')),
  achieved_on   date not null,
  audience      text not null check (audience in ('academy', 'students')),
  show_students boolean not null default false,   -- the linked students' first names
  status        text not null default 'draft' check (status in ('draft', 'published', 'unpublished')),
  publish_at    timestamptz,
  expire_at     timestamptz,
  pinned        boolean not null default false,
  position      bigint not null,                  -- the highest first
  image_key     text check (image_key ~ '^[A-Za-z0-9_-]{22}$'),   -- the file <academy>/<post>/<key>.jpg
  image_focus   text not null default 'center' check (image_focus in ('top', 'center', 'bottom')),
  permission_by uuid references public.profiles(id) on delete set null,
  permission_at timestamptz,                      -- "the parents of every child in this post agreed"
  system_note   text check (char_length(system_note) <= 300),
  version       int not null default 1,
  created_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_by    uuid references public.profiles(id) on delete set null,
  updated_at    timestamptz not null default now(),
  constraint family_posts_period check (expire_at is null or publish_at is null or expire_at > publish_at)
);
create index if not exists family_posts_order_idx on app_private.family_posts (academy_id, pinned desc, position desc, id desc);

create table if not exists app_private.family_post_students (
  post_id    uuid not null references app_private.family_posts(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  primary key (post_id, student_id)
);
create index if not exists family_post_students_student_idx on app_private.family_post_students (student_id);

/* Files to remove from storage. A file is noted before it is uploaded (due in an hour) and the note goes when a post uses
   it; dropping or deleting it notes it again, in the same transaction. So a crash never leaves a photo behind. */
create table if not exists app_private.family_post_trash (
  path   text primary key check (path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[A-Za-z0-9_-]{22}\.jpg$'),
  due_at timestamptz not null default now()
);
create index if not exists family_post_trash_due_idx on app_private.family_post_trash (due_at);

-- The private bucket (skipped where there is no storage, as in the database tests). No storage.objects policy: only the server's key.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('academy-achievements', 'academy-achievements', false, 1048576, array['image/jpeg'])
    on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
  end if;
end $$;

-- ═══ 2. The picture files follow their posts ═════════════════════════════════════════════════════════════════════════
create or replace function app_private.family_post_path(p_academy uuid, p_post uuid, p_key text)
returns text language sql immutable set search_path = '' as $$
  select p_academy::text || '/' || p_post::text || '/' || p_key || '.jpg'
$$;

create or replace function app_private.family_on_post_file()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.image_key is not null and (tg_op = 'DELETE' or new.image_key is distinct from old.image_key) then
    insert into app_private.family_post_trash (path) values (app_private.family_post_path(old.academy_id, old.id, old.image_key))
    on conflict (path) do update set due_at = now();
  end if;
  return null;
end $$;
drop trigger if exists family_on_post_file on app_private.family_posts;
create trigger family_on_post_file after delete or update of image_key on app_private.family_posts
  for each row execute function app_private.family_on_post_file();

/* A linked student deleted for good (not unlinked by staff: then the student is still there): the post is taken down and its
   picture goes, because it may show that child. The text stays for staff to correct. */
create or replace function app_private.family_on_post_student_gone()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.students s where s.id = old.student_id) then
    update app_private.family_posts p
       set status = case when p.status = 'published' then 'unpublished' else p.status end, image_key = null,
           permission_by = null, permission_at = null, version = p.version + 1, updated_at = now(),
           system_note = 'A student linked to this post was deleted, so it was taken down and its picture removed. Check the text before publishing again.'
     where p.id = old.post_id;
  end if;
  return null;
end $$;
drop trigger if exists family_on_post_student_gone on app_private.family_post_students;
create trigger family_on_post_student_gone after delete on app_private.family_post_students
  for each row execute function app_private.family_on_post_student_gone();

-- ═══ 3. What a family sees ═══════════════════════════════════════════════════════════════════════════════════════════
/* The one rule: may this child's family see this post now? */
create or replace function app_private.family_post_visible(p app_private.family_posts, p_student uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p.status = 'published' and (p.publish_at is null or p.publish_at <= now()) and (p.expire_at is null or p.expire_at > now())
     and case p.audience
           when 'academy' then true
           else exists (select 1 from app_private.family_post_students x where x.post_id = p.id and x.student_id = p_student) end
     and not exists (select 1 from app_private.family_post_students x join public.students s on s.id = x.student_id
                     where x.post_id = p.id and s.deleted_at is not null)
$$;

/* A post as the app gets it. image_key becomes a signed address on the server and never leaves it. */
create or replace function app_private.family_post_json(p app_private.family_posts, p_details boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
      'post_id', p.id::text, 'title', p.title, 'summary', nullif(p.summary, ''), 'category', p.category,
      'date', to_char(p.achieved_on, 'YYYY-MM-DD'), 'pinned', p.pinned, 'image_key', p.image_key, 'image_focus', p.image_focus,
      'branches', '[]'::jsonb,
      'students', case when p.show_students then
          (select coalesce(jsonb_agg(app_private.family_first_name(s.full_name) order by s.full_name), '[]'::jsonb)
           from app_private.family_post_students x join public.students s on s.id = x.student_id where x.post_id = p.id) else '[]'::jsonb end)
    || case when p_details then jsonb_build_object('details', nullif(p.details, '')) else '{}'::jsonb end
$$;

/* The posts for one child, pinned first, then in the staff's order. The cursor names the last post of the page before. */
create or replace function app_private.family_posts_for(p_academy uuid, p_student uuid, p_cursor text, p_limit int)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_pin boolean; v_pos bigint; v_id uuid; v_items jsonb; v_next text;
begin
  if p_cursor ~ '^[01]\.\d{1,18}\.[0-9a-f-]{36}$' and app_private.family_uuid(split_part(p_cursor, '.', 3)) is not null then
    v_pin := split_part(p_cursor, '.', 1) = '1';
    v_pos := split_part(p_cursor, '.', 2)::bigint;
    v_id := split_part(p_cursor, '.', 3)::uuid;
  end if;
  with page as (
    select p from app_private.family_posts p
    where p.academy_id = p_academy and p.status = 'published' and (v_id is null or (p.pinned, p.position, p.id) < (v_pin, v_pos, v_id))
      and app_private.family_post_visible(p, p_student)
    order by p.pinned desc, p.position desc, p.id desc limit p_limit + 1),
  numbered as (select (p).*, p as whole, row_number() over (order by (p).pinned desc, (p).position desc, (p).id desc) as n from page)
  select coalesce(jsonb_agg(app_private.family_post_json(x.whole, false) order by x.n) filter (where x.n <= p_limit), '[]'::jsonb),
         case when count(*) > p_limit then
           max(case when x.n = p_limit then (case when x.pinned then '1' else '0' end) || '.' || x.position || '.' || x.id end) end
    into v_items, v_next
  from numbered x;
  return jsonb_build_object('items', v_items, 'next_cursor', v_next);
end $$;

/* The check every child answer makes after finding the child: the consent is given. */
create or replace function app_private.family_child_refusal(p_family uuid, p_academy uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when not app_private.family_consented(p_family, p_academy)
              then app_private.family_err(403, 'consent_required', 'Please accept the family consent first.') end
$$;

create or replace function public.family_child_posts(p_access text, p_child text, p_cursor text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb := app_private.family_ctx(p_access); s public.students; v_no jsonb;
begin
  if not (v ->> 'ok')::boolean then return v; end if;
  s := app_private.family_student((v ->> 'family')::uuid, p_child);
  if s.id is null then return app_private.family_err(404, 'not_found', 'Student not found.'); end if;
  v_no := app_private.family_child_refusal((v ->> 'family')::uuid, (v ->> 'academy')::uuid);
  if v_no is not null then return v_no; end if;
  return jsonb_build_object('ok', true, 'child_id', p_child, 'session', v ->> 'session')
    || app_private.family_posts_for((v ->> 'academy')::uuid, s.id, p_cursor, 20);
end $$;

create or replace function public.family_child_post(p_access text, p_child text, p_post text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb := app_private.family_ctx(p_access); s public.students; v_no jsonb; p app_private.family_posts;
begin
  if not (v ->> 'ok')::boolean then return v; end if;
  s := app_private.family_student((v ->> 'family')::uuid, p_child);
  if s.id is null then return app_private.family_err(404, 'not_found', 'Student not found.'); end if;
  v_no := app_private.family_child_refusal((v ->> 'family')::uuid, (v ->> 'academy')::uuid);
  if v_no is not null then return v_no; end if;
  select * into p from app_private.family_posts x where x.id = app_private.family_uuid(p_post) and x.academy_id = (v ->> 'academy')::uuid;
  if p.id is null or not app_private.family_post_visible(p, s.id) then
    -- its own code: the app takes "not_found" under a child as "this child is gone" and opens the brother or sister
    return app_private.family_err(404, 'post_gone', 'This achievement is no longer available.');
  end if;
  return jsonb_build_object('ok', true, 'child_id', p_child, 'session', v ->> 'session', 'post', app_private.family_post_json(p, true));
end $$;

/* The file behind a signed picture address: every check again, as the address names the device's sign-in, the child, the post
   and the file. Anything that does not hold any more is "not found". */
create or replace function public.family_post_picture(p_session uuid, p_child uuid, p_post uuid, p_key text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v record; p app_private.family_posts;
begin
  select s.id as student, f.id as fid, f.academy_id into v
  from app_private.family_sessions x
  join app_private.families f on f.id = x.family_id and f.status = 'active'
  join app_private.family_app_settings fs on fs.academy_id = f.academy_id and fs.enabled
  join app_private.family_children fc on fc.id = p_child and fc.family_id = f.id
  join public.students s on s.id = fc.student_id and s.status = 'current' and s.deleted_at is null
  where x.id = p_session and x.revoked_at is null and x.refresh_expires_at > now();
  if found and app_private.family_child_refusal(v.fid, v.academy_id) is null then
    select * into p from app_private.family_posts x where x.id = p_post and x.academy_id = v.academy_id and x.image_key = p_key;
    if p.id is not null and app_private.family_post_visible(p, v.student) then
      return jsonb_build_object('ok', true, 'path', app_private.family_post_path(p.academy_id, p.id, p.image_key));
    end if;
  end if;
  return app_private.family_err(404, 'not_found', 'Not found.');
end $$;

/* The home screen, with the first eight posts (academy_achievements) and the session their pictures are signed for. */
create or replace function public.family_child_home(p_access text, p_child text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb := app_private.family_ctx(p_access); s public.students; v_now timestamp; v_today date; v_month jsonb;
        v_rows jsonb; v_today_row jsonb; v_status text; v_slot jsonb; v_note text; v_syl jsonb; v_hw jsonb; v_high jsonb; v_colors jsonb;
begin
  if not (v ->> 'ok')::boolean then return v; end if;
  s := app_private.family_student((v ->> 'family')::uuid, p_child);
  if s.id is null then return app_private.family_err(404, 'not_found', 'Student not found.'); end if;
  if not app_private.family_consented((v ->> 'family')::uuid, (v ->> 'academy')::uuid) then
    -- the app shows the consent first; the database holds the student's details back until it is given
    return app_private.family_err(403, 'consent_required', 'Please accept the family consent first.');
  end if;
  v_now := now() at time zone public.academy_tz();
  v_today := v_now::date;
  v_month := app_private.family_month(s, to_char(v_today, 'YYYY-MM'));
  select coalesce(jsonb_agg(r order by r ->> 'start'), '[]'::jsonb) into v_rows
  from jsonb_array_elements(v_month -> 'rows') r where (r ->> 'date')::date = v_today;
  -- today's class: the one going on or next, else the day's last one
  select r into v_today_row from jsonb_array_elements(v_rows) r
  where (r ->> 'end')::time > v_now::time order by r ->> 'start' limit 1;
  if v_today_row is null then
    v_today_row := v_rows -> (jsonb_array_length(v_rows) - 1);
  end if;
  if v_today_row is null then
    v_status := case when public.student_on_break(s.id, v_today) then 'on_break' else 'no_class' end;
  else
    v_slot := app_private.family_slot(v_today, (v_today_row ->> 'start')::time, (v_today_row ->> 'end')::time, v_today_row ->> 'label',
                                      v_today_row ->> 'type', v_today_row ->> 'coach');
    v_status := case v_today_row ->> 'status'
      when 'holiday' then 'holiday' when 'cancelled' then 'cancelled'
      when 'present' then 'completed' when 'compensatory' then 'completed'
      when 'waiting' then 'pending_approval' when 'absent' then 'absent'
      else case when v_now::time < (v_today_row ->> 'start')::time then 'scheduled'
                when v_now::time < (v_today_row ->> 'end')::time then 'in_class'
                else 'pending_approval' end end;
    v_note := case when v_status = 'pending_approval' and v_today_row ->> 'status' <> 'waiting' then 'Attendance not recorded yet'
                   when v_status = 'holiday' then (select h.name from public.class_sessions cs join public.class_session_students css on css.session_id = cs.id
                                                   join public.holidays h on h.id = cs.holiday_id
                                                   where css.student_id = s.id and cs.class_date = v_today limit 1) end;
  end if;
  if v_status in ('no_class', 'on_break') then
    v_note := case when v_status = 'on_break' then 'On a break' else null end;
  end if;
  v_syl := app_private.family_syllabus(s.id);
  v_hw := app_private.family_homework(s.id, null, 1);
  v_high := app_private.family_highlights(s.id);
  if v_high <> '[]'::jsonb then
    select jsonb_build_object('primary', fs.theme ->> 'primary', 'accent', fs.theme ->> 'accent') into v_colors
    from app_private.family_app_settings fs where fs.academy_id = (v ->> 'academy')::uuid;
  end if;
  return jsonb_build_object('ok', true,
    'child_id', p_child,
    'server_time', app_private.family_now_iso(),
    'next_class', app_private.family_next_class(s.id),
    'today', jsonb_build_object('date', to_char(v_today, 'YYYY-MM-DD'), 'status', v_status, 'slot', v_slot, 'status_note', v_note),
    'attendance', v_month -> 'summary',
    'syllabus', jsonb_build_object('level_name', v_syl ->> 'level_name', 'percent', (v_syl ->> 'percent')::numeric),
    'homework_preview', v_hw -> 'items' -> 0,
    'highlights', v_high,
    'highlight_colors', v_colors,
    'academy_achievements', app_private.family_posts_for((v ->> 'academy')::uuid, s.id, null, 8) -> 'items',
    'session', v ->> 'session',
    'unread_alerts', app_private.family_unread((v ->> 'family')::uuid));
end $$;

-- ═══ 4. Staff ════════════════════════════════════════════════════════════════════════════════════════════════════════
/* May this person change the post? A Super Admin: every post. An Admin: only a post for named students; what the whole
   academy sees is the Super Admins'. */
create or replace function app_private.family_post_mine(p app_private.family_posts, p_actor uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.actor_role(p_actor) = 'super_admin'
         or (public.actor_role(p_actor) = 'admin' and p.audience = 'students'
             and exists (select 1 from app_private.family_post_students x where x.post_id = p.id)), false)
$$;

/* A post on the staff's screen, or null when this person may not see it: theirs to change, or live. */
create or replace function app_private.family_post_card(p app_private.family_posts, p_actor uuid, p_full boolean)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_mine boolean := app_private.family_post_mine(p, p_actor); v_state text;
begin
  v_state := case when p.status <> 'published' then p.status
                  when p.expire_at <= now() then 'expired'
                  when p.publish_at > now() then 'scheduled' else 'live' end;
  if not (v_mine or v_state = 'live') then return null; end if;
  return jsonb_build_object(
      'id', p.id, 'title', p.title, 'summary', p.summary, 'category', p.category, 'achieved_on', to_char(p.achieved_on, 'YYYY-MM-DD'),
      'audience', p.audience, 'show_students', p.show_students, 'state', v_state, 'status', p.status,
      'publish_at', p.publish_at, 'expire_at', p.expire_at, 'pinned', p.pinned, 'position', p.position, 'image_focus', p.image_focus,
      'image_path', case when p.image_key is not null then app_private.family_post_path(p.academy_id, p.id, p.image_key) end,
      'permission_at', p.permission_at, 'system_note', p.system_note, 'version', p.version, 'updated_at', p.updated_at,
      'updated_by', (select pr.full_name from public.profiles pr where pr.id = p.updated_by),
      'can_edit', v_mine,
      'students', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.full_name, 'in_bin', s.deleted_at is not null) order by s.full_name), '[]'::jsonb)
                   from app_private.family_post_students x join public.students s on s.id = x.student_id
                   where x.post_id = p.id))
    || case when p_full then jsonb_build_object('details', p.details) else '{}'::jsonb end;
end $$;

create or replace function app_private.family_post_log(p_actor uuid, p_action text, p app_private.family_posts, p_meta jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_logs (actor_user_id, action, target_type, target_id, metadata)
  values (p_actor, p_action, 'family_post', p.id::text,
          jsonb_build_object('module', 'family_app', 'page', 'Academy achievements', 'audience', p.audience, 'category', p.category)
            || coalesce(p_meta, '{}'::jsonb));
end $$;

/* Somebody else saved the post after this screen read it: nothing is overwritten. */
create or replace function app_private.family_post_changed()
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('ok', false, 'status', 409, 'error', 'changed',
    'message', 'Somebody else changed this achievement meanwhile, so nothing was saved. Load it again, then make your change.')
$$;

/* The post, locked, when this person may change it. */
create or replace function app_private.family_post_for(p_actor uuid, p_id uuid)
returns app_private.family_posts language plpgsql security definer set search_path = '' as $$
declare p app_private.family_posts;
begin
  perform public.require_staff_actor(p_actor);
  select * into p from app_private.family_posts where id = p_id for update;
  if p.id is null or app_private.family_post_card(p, p_actor, false) is null then
    raise exception 'Achievement not found.' using errcode = 'P0002';
  end if;
  if not app_private.family_post_mine(p, p_actor) then
    raise exception 'Only a Super Admin can change an achievement for the whole academy.' using errcode = '42501';
  end if;
  return p;
end $$;

/* The permission rule: a published post with a picture or a linked student has the parents' permission recorded. */
create or replace function app_private.family_post_permission_check(p app_private.family_posts)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if p.status = 'published' and p.permission_at is null
     and (p.image_key is not null or exists (select 1 from app_private.family_post_students x where x.post_id = p.id)) then
    raise exception 'Confirm that the parents of every child in this post agreed before families can see it.' using errcode = '22023';
  end if;
end $$;

create or replace function public.family_posts_staff(p_actor uuid, p_state text default null, p_cursor text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_acad uuid; r record; v_items jsonb := '[]'::jsonb; v_n int := 0; v_card jsonb; v_next text; v_pin boolean; v_pos bigint; v_id uuid;
begin
  perform public.require_staff_actor(p_actor);
  v_acad := public.default_academy();
  if p_cursor ~ '^[01]\.\d{1,18}\.[0-9a-f-]{36}$' and app_private.family_uuid(split_part(p_cursor, '.', 3)) is not null then
    v_pin := split_part(p_cursor, '.', 1) = '1';
    v_pos := split_part(p_cursor, '.', 2)::bigint;
    v_id := split_part(p_cursor, '.', 3)::uuid;
  end if;
  for r in select p from app_private.family_posts p
           where p.academy_id = v_acad and (v_id is null or (p.pinned, p.position, p.id) < (v_pin, v_pos, v_id))
           order by p.pinned desc, p.position desc, p.id desc loop
    v_card := app_private.family_post_card(r.p, p_actor, false);
    continue when v_card is null or (p_state is not null and v_card ->> 'state' <> p_state);
    if v_n = 30 then
      v_next := (v_items -> 29 ->> 'pinned')::boolean::int || '.' || (v_items -> 29 ->> 'position') || '.' || (v_items -> 29 ->> 'id');
      exit;
    end if;
    v_items := v_items || jsonb_build_array(v_card);
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'items', v_items, 'next_cursor', v_next,
    'can_academy', public.actor_role(p_actor) = 'super_admin');
end $$;

create or replace function public.family_post_get(p_actor uuid, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p app_private.family_posts; v jsonb;
begin
  perform public.require_staff_actor(p_actor);
  select * into p from app_private.family_posts where id = p_id;
  if p.id is not null then v := app_private.family_post_card(p, p_actor, true); end if;
  if v is null then raise exception 'Achievement not found.' using errcode = 'P0002'; end if;
  return jsonb_build_object('ok', true, 'post', v);
end $$;

/* A new draft (p_version null; the same id again gives back the same post) or a change. Fields that are not sent stay. */
create or replace function public.family_post_save(p_actor uuid, p_id uuid, p_version int, p_fields jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p app_private.family_posts; v_new boolean := p_version is null; v_acad uuid; v_students uuid[]; v_was uuid[]; v_more boolean := false; v_named boolean := false;
        f jsonb := coalesce(p_fields, '{}'::jsonb);
begin
  perform public.require_staff_actor(p_actor);
  v_acad := public.default_academy();
  if p_id is null or v_acad is null then raise exception 'The achievement is missing.' using errcode = '22023'; end if;
  if v_new then
    perform pg_advisory_xact_lock(hashtextextended('family_posts:' || v_acad, 0));   -- one position each
    select * into p from app_private.family_posts where id = p_id;
    if p.id is not null then   -- the same click again (its answer got lost)
      if p.academy_id = v_acad and p.created_by = p_actor then
        return jsonb_build_object('ok', true, 'post', app_private.family_post_card(p, p_actor, true));
      end if;
      raise exception 'Please start the achievement again.' using errcode = '22023';
    end if;
    p.id := p_id; p.academy_id := v_acad; p.status := 'draft'; p.version := 0; p.pinned := false; p.show_students := false;
    p.summary := ''; p.details := ''; p.image_focus := 'center'; p.created_by := p_actor; p.created_at := now();
    select coalesce(max(position), 0) + 1 into p.position from app_private.family_posts where academy_id = v_acad;
  else
    p := app_private.family_post_for(p_actor, p_id);
    if p.version is distinct from p_version then return app_private.family_post_changed(); end if;
  end if;

  if f ? 'title' or v_new then p.title := btrim(coalesce(f ->> 'title', '')); end if;
  if f ? 'summary' then p.summary := btrim(coalesce(f ->> 'summary', '')); end if;
  if f ? 'details' then p.details := btrim(coalesce(f ->> 'details', '')); end if;
  if f ? 'category' or v_new then p.category := f ->> 'category'; end if;
  if f ? 'achieved_on' or v_new then p.achieved_on := app_private.family_date(f ->> 'achieved_on'); end if;
  if f ? 'audience' or v_new then p.audience := f ->> 'audience'; end if;
  if f ? 'show_students' then
    v_named := not p.show_students and coalesce((f ->> 'show_students')::boolean, false);
    p.show_students := coalesce((f ->> 'show_students')::boolean, false);
  end if;
  if f ? 'pinned' then p.pinned := coalesce((f ->> 'pinned')::boolean, false); end if;
  if f ? 'image_focus' then p.image_focus := coalesce(f ->> 'image_focus', 'center'); end if;
  if f ? 'publish_at' then p.publish_at := (f ->> 'publish_at')::timestamptz; end if;
  if f ? 'expire_at' then p.expire_at := (f ->> 'expire_at')::timestamptz; end if;

  if char_length(p.title) not between 3 and 100 then raise exception 'Give a title of 3 to 100 characters.' using errcode = '22023'; end if;
  if char_length(p.summary) > 200 then raise exception 'Keep the short description under 200 characters.' using errcode = '22023'; end if;
  if char_length(p.details) > 4000 then raise exception 'Keep the full text under 4000 characters.' using errcode = '22023'; end if;
  if p.category is null or p.category not in ('tournament_winner', 'student_achievement', 'academy_milestone', 'championship',
                                              'international_recognition', 'coach_achievement', 'special_recognition') then
    raise exception 'Choose a category.' using errcode = '22023';
  end if;
  if p.achieved_on is null or p.achieved_on > public.att_today() or p.achieved_on < date '1950-01-01' then
    raise exception 'Give the date of the achievement: today or earlier.' using errcode = '22023';
  end if;
  if p.audience is null or p.audience not in ('academy', 'students') then raise exception 'Choose who sees it.' using errcode = '22023'; end if;
  if p.image_focus not in ('top', 'center', 'bottom') then raise exception 'Choose the part of the picture to show.' using errcode = '22023'; end if;
  if p.expire_at is not null and p.expire_at <= coalesce(p.publish_at, '-infinity') then
    raise exception 'The end must be after the start.' using errcode = '22023';
  end if;

  v_was := array(select x.student_id from app_private.family_post_students x where x.post_id = p_id);
  v_students := v_was;
  if f ? 'student_ids' then
    if jsonb_typeof(f -> 'student_ids') <> 'array' or jsonb_array_length(f -> 'student_ids') > 30 then raise exception 'Choose at most 30 students.' using errcode = '22023'; end if;
    v_students := array(select distinct app_private.family_uuid(x) from jsonb_array_elements_text(f -> 'student_ids') x);
  end if;
  if p.audience = 'students' and cardinality(v_students) = 0 then raise exception 'Choose at least one student.' using errcode = '22023'; end if;
  if p.audience = 'academy' and public.actor_role(p_actor) is distinct from 'super_admin' then
    raise exception 'Only a Super Admin can post for the whole academy. Choose the students it is for.' using errcode = '42501';
  end if;
  if exists (select 1 from unnest(v_students) x where not exists (select 1 from public.students s where s.id = x
                                                                    and (s.deleted_at is null or x = any (v_was)))) then
    raise exception 'Choose the students again.' using errcode = '22023';
  end if;

  -- another child in the post, or first names switched on: the permission is asked again
  v_more := exists (select 1 from unnest(v_students) x where not (x = any (v_was)));
  if coalesce((f ->> 'permission')::boolean, false) then
    p.permission_by := p_actor; p.permission_at := now();
  elsif v_more or v_named or f ->> 'permission' = 'false' then
    p.permission_by := null; p.permission_at := null;
  end if;
  p.version := p.version + 1; p.updated_by := p_actor; p.updated_at := now(); p.system_note := null;

  if v_new then
    insert into app_private.family_posts select p.*;
  else
    update app_private.family_posts x set title = p.title, summary = p.summary, details = p.details, category = p.category, achieved_on = p.achieved_on,
      audience = p.audience, show_students = p.show_students, publish_at = p.publish_at, expire_at = p.expire_at, pinned = p.pinned,
      image_focus = p.image_focus, permission_by = p.permission_by, permission_at = p.permission_at, system_note = null,
      version = p.version, updated_by = p.updated_by, updated_at = p.updated_at where x.id = p_id;
  end if;
  delete from app_private.family_post_students x where x.post_id = p_id and not (x.student_id = any (v_students));
  insert into app_private.family_post_students (post_id, student_id) select p_id, x from unnest(v_students) x on conflict do nothing;
  perform app_private.family_post_permission_check(p);
  perform app_private.family_post_log(p_actor, case when v_new then 'family.post_created' else 'family.post_changed' end, p,
    jsonb_build_object('fields', (select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_object_keys(f) k), 'permission', p.permission_at is not null));
  return jsonb_build_object('ok', true, 'post', app_private.family_post_card(p, p_actor, true));
end $$;

create or replace function public.family_post_status(p_actor uuid, p_id uuid, p_version int, p_publish boolean, p_permission boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p app_private.family_posts := app_private.family_post_for(p_actor, p_id);
begin
  if p.version is distinct from p_version then return app_private.family_post_changed(); end if;
  if p_publish and p.expire_at <= now() then raise exception 'Its end time is over. Change the end time first.' using errcode = '22023'; end if;
  if p_publish and p.audience = 'students' and not exists (select 1 from app_private.family_post_students x where x.post_id = p_id) then
    raise exception 'Choose who sees it first.' using errcode = '22023';
  end if;
  p.status := case when p_publish then 'published' when p.status = 'draft' then 'draft' else 'unpublished' end;
  if p_publish and p_permission then p.permission_by := p_actor; p.permission_at := now(); end if;
  p.version := p.version + 1;
  perform app_private.family_post_permission_check(p);
  update app_private.family_posts x set status = p.status, permission_by = p.permission_by, permission_at = p.permission_at, version = p.version,
    system_note = case when p_publish then null else x.system_note end, updated_by = p_actor, updated_at = now() where x.id = p_id returning * into p;
  perform app_private.family_post_log(p_actor, case when p_publish then 'family.post_published' else 'family.post_unpublished' end, p,
    jsonb_build_object('permission', p.permission_at is not null));
  return jsonb_build_object('ok', true, 'post', app_private.family_post_card(p, p_actor, true));
end $$;

/* Before a picture is uploaded: may this person change this post? The file is noted for removal in an hour. */
create or replace function public.family_post_image_start(p_actor uuid, p_id uuid, p_version int, p_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p app_private.family_posts := app_private.family_post_for(p_actor, p_id); v_path text;
begin
  if p.version is distinct from p_version then return app_private.family_post_changed(); end if;
  if p_key is null or p_key !~ '^[A-Za-z0-9_-]{22}$' then raise exception 'The picture is missing.' using errcode = '22023'; end if;
  v_path := app_private.family_post_path(p.academy_id, p.id, p_key);
  insert into app_private.family_post_trash (path, due_at) values (v_path, now() + interval '1 hour');
  return jsonb_build_object('ok', true, 'path', v_path);
end $$;

/* The post uses the uploaded file (p_key), or no picture any more (null). A new picture asks for the permission again. */
create or replace function public.family_post_image_set(p_actor uuid, p_id uuid, p_version int, p_key text, p_permission boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p app_private.family_posts := app_private.family_post_for(p_actor, p_id);
begin
  if p.version is distinct from p_version then return app_private.family_post_changed(); end if;
  if p_key is not null then
    delete from app_private.family_post_trash where path = app_private.family_post_path(p.academy_id, p.id, p_key) and due_at > now();
    if not found then raise exception 'The picture did not arrive. Choose it again.' using errcode = '22023'; end if;
    p.permission_by := case when p_permission then p_actor end;
    p.permission_at := case when p_permission then now() end;
  end if;
  p.image_key := p_key;
  p.version := p.version + 1;
  perform app_private.family_post_permission_check(p);
  update app_private.family_posts x set image_key = p.image_key, permission_by = p.permission_by, permission_at = p.permission_at,
    version = p.version, updated_by = p_actor, updated_at = now() where x.id = p_id returning * into p;
  perform app_private.family_post_log(p_actor, 'family.post_picture', p,
    jsonb_build_object('picture', p_key is not null, 'permission', p.permission_at is not null));
  return jsonb_build_object('ok', true, 'post', app_private.family_post_card(p, p_actor, true));
end $$;

create or replace function public.family_post_delete(p_actor uuid, p_id uuid, p_version int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p app_private.family_posts := app_private.family_post_for(p_actor, p_id);
begin
  if p.version is distinct from p_version then return app_private.family_post_changed(); end if;
  perform app_private.family_post_log(p_actor, 'family.post_deleted', p, null);
  delete from app_private.family_posts where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

/* The posts on the screen, from top to bottom: they share out the places they have, so the posts not named stay where they are. */
create or replace function public.family_posts_order(p_actor uuid, p_ids uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_acad uuid; v_n int; p app_private.family_posts;
begin
  perform public.require_staff_actor(p_actor);
  v_acad := public.default_academy();
  if p_ids is null or cardinality(p_ids) not between 2 and 100 or cardinality(p_ids) <> (select count(distinct x) from unnest(p_ids) x) then
    raise exception 'Choose the order again.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('family_posts:' || v_acad, 0));
  select count(*) into v_n from app_private.family_posts x where x.id = any (p_ids) and app_private.family_post_mine(x, p_actor);
  if v_n <> cardinality(p_ids) then
    raise exception 'You can only order achievements you may change. Load the page again.' using errcode = '42501';
  end if;
  with places as (select x.position, row_number() over (order by x.position desc) as n from app_private.family_posts x where x.id = any (p_ids)),
       wanted as (select w.id, w.n from unnest(p_ids) with ordinality w(id, n))
  update app_private.family_posts x set position = places.position from wanted join places using (n) where x.id = wanted.id and x.position <> places.position;
  get diagnostics v_n = row_count;
  if v_n > 0 then
    select * into p from app_private.family_posts where id = p_ids[1];
    perform app_private.family_post_log(p_actor, 'family.posts_ordered', p, jsonb_build_object('moved', v_n));
  end if;
  return jsonb_build_object('ok', true, 'moved', v_n);
end $$;

-- ═══ 5. The files to remove (the server's background work) ═══════════════════════════════════════════════════════════
create or replace function public.family_post_trash_due(p_limit int default 100)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('ok', true, 'paths', coalesce((select jsonb_agg(x.path) from (
    select t.path from app_private.family_post_trash t where t.due_at <= now() order by t.due_at limit least(greatest(p_limit, 1), 500)) x), '[]'::jsonb))
$$;
create or replace function public.family_post_trash_done(p_paths text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  delete from app_private.family_post_trash where path = any (p_paths) and due_at <= now();
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', true, 'removed', v_n);
end $$;

-- ═══ 6. Who may call what: the server's secret key only ══════════════════════════════════════════════════════════════
-- The tables: nobody but the functions above. The functions: every one whose name starts with family_ (the first file's too), found by
-- name, so that a changed list of arguments can never leave one open.
do $$
declare t text; f record;
begin
  foreach t in array array['family_posts', 'family_post_students', 'family_post_trash'] loop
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
