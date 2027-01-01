-- Two people, one record: no silent overwriting in the other forms (Bathri, 2027-01-01: "yes for all"; plan and progress:
-- docs/PLAN_no_silent_overwrite_2027-01-01.md). The student form has it since 20261231259000. Only new functions: no row, no column and
-- no older function changes, safe to run more than once. Take back: the website before it does not use them.
-- (260000 is the view of the Absolute Weekly Schedule, on its own branch.)
--
-- The rule: the form sends the fields that were changed and what each of them was when the form was opened (p_seen). Here, under the
-- row's lock and in the transaction of the save: a field that somebody else has changed meanwhile to another value stops the save (409
-- "stale", with the values of now); different fields are both kept; the same value, or the same Save once more, is no conflict. A field
-- that is not in p_seen is not checked (a window opened before this update).

-- ═══ 1. Shared ═══════════════════════════════════════════════════════════════

/* One value for comparing: null, '', [] and spaces are the same; 1200 is "1200"; names and words in a list may have any order (numbers keep
   theirs: the limits of the seven days); a week is the same with or without its days off; a coach's scheduling name and other spellings are
   stored in capitals. */
create or replace function app_private.form_field_text(p_key text, p_value jsonb)
returns text language plpgsql stable set search_path = '' as $$
declare v text;
begin
  if p_value is null or p_value in ('null'::jsonb, '[]'::jsonb) then return ''; end if;
  if jsonb_typeof(p_value) = 'object' then
    if p_key like '%\_availability' then return coalesce(public.availability_clean(p_value)::text, ''); end if;
    return (select coalesce(jsonb_object_agg(k, x) filter (where x not in ('[]'::jsonb, 'null'::jsonb)), '{}'::jsonb)::text from jsonb_each(p_value) e(k, x));
  end if;
  if jsonb_typeof(p_value) = 'array' then
    if exists (select 1 from jsonb_array_elements(p_value) e(x) where jsonb_typeof(x) <> 'string') then return p_value::text; end if;
    v := (select coalesce(string_agg(distinct w, '|' order by w), '')
            from (select regexp_replace(btrim(case when p_key = 'aliases' then upper(x) else x end), '\s+', ' ', 'g') w from jsonb_array_elements_text(p_value) e(x)) y where w <> '');
  else
    v := regexp_replace(btrim(p_value #>> '{}'), '\s+', ' ', 'g');
  end if;
  return case when p_key = 'engine_key' then upper(v) else v end;
end $$;
revoke execute on function app_private.form_field_text(text, jsonb) from public, anon, authenticated;

/* The fields somebody else changed since the form was opened, and not to the value that is being saved, with their values of now. */
create or replace function app_private.form_stale_fields(p_now jsonb, p_seen jsonb, p_fields jsonb)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_object_agg(k, p_now -> k), '{}'::jsonb)
    from jsonb_object_keys(coalesce(p_seen, '{}'::jsonb)) k
   where p_fields ? k and p_now ? k
     and app_private.form_field_text(k, p_now -> k) <> app_private.form_field_text(k, p_seen -> k)
     and app_private.form_field_text(k, p_now -> k) <> app_private.form_field_text(k, p_fields -> k)
$$;
revoke execute on function app_private.form_stale_fields(jsonb, jsonb, jsonb) from public, anon, authenticated;

create or replace function app_private.form_stale_answer(p_current jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('ok', false, 'error', 'stale', 'status', 409,
    'message', 'Someone else changed the same details while this form was open. Nothing was saved.',
    'details', jsonb_build_object('current', p_current))
$$;
revoke execute on function app_private.form_stale_answer(jsonb) from public, anon, authenticated;

-- ═══ 2. Outside tournament results ═══════════════════════════════════════════

/* records_save for an edited result. The academy tournament it came from (session_id) is saved in the same transaction: before, a refused
   link came after the save. */
create or replace function public.records_save_checked(p_actor uuid, p_id uuid, p_fields jsonb, p_seen jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_now   jsonb;
  v_other jsonb;
  v_r     jsonb;
  v_link  jsonb;
begin
  perform public.require_staff_actor(p_actor);
  if p_id is null then raise exception 'Which record?' using errcode = '22023'; end if;
  select to_jsonb(r) into v_now from public.tournament_records r where r.id = p_id and r.deleted_at is null for update;
  if found then                                    -- not found: records_save answers
    v_other := app_private.form_stale_fields(v_now, p_seen, p_fields);
    if v_other <> '{}'::jsonb then return app_private.form_stale_answer(v_other); end if;
  end if;
  v_r := public.records_save(p_actor, p_id, p_fields - 'session_id');
  if (v_r ->> 'ok')::boolean is not true or not (p_fields ? 'session_id') then return v_r; end if;
  v_link := public.records_link_session(p_actor, p_id, nullif(p_fields ->> 'session_id', '')::uuid);
  if (v_link ->> 'ok')::boolean is not true then   -- nothing is kept, the result itself neither
    raise exception '%', coalesce(v_link ->> 'message', 'Could not link the tournament.') using errcode = '22023';
  end if;
  return v_r;
end $$;
revoke execute on function public.records_save_checked(uuid, uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.records_save_checked(uuid, uuid, jsonb, jsonb) to service_role;

-- ═══ 3. Compensation requests ════════════════════════════════════════════════

/* compensation_request_update with only the changed values: count, windows (the times), sunday_override, note. A value that is not sent stays as
   it is now. The times and the Sunday override belong together: the form sends both or none. Nothing sent = nothing is written. */
create or replace function public.compensation_request_update_checked(p_actor uuid, p_id uuid, p_fields jsonb, p_seen jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_r     public.compensation_requests%rowtype;
  v_all   jsonb;
  v_other jsonb;
begin
  perform public.require_staff_actor(p_actor);
  select * into v_r from public.compensation_requests where id = p_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', 'Compensation request not found.');
  end if;
  v_all := jsonb_build_object('count', v_r.requested_count, 'windows', v_r.available_timings, 'sunday_override', v_r.sunday_override, 'note', v_r.note);
  if v_r.status <> 'cancelled' then                -- a cancelled one: compensation_request_update answers
    v_other := app_private.form_stale_fields(v_all, p_seen, p_fields);
    if v_other <> '{}'::jsonb then return app_private.form_stale_answer(v_other); end if;
    if coalesce(p_fields, '{}'::jsonb) = '{}'::jsonb then
      return jsonb_build_object('ok', true, 'request', public.compensation_request_json(p_id));
    end if;
  end if;
  v_all := v_all || coalesce(p_fields, '{}'::jsonb);
  return public.compensation_request_update(p_actor, p_id, (v_all ->> 'count')::int, v_all -> 'windows', (v_all ->> 'sunday_override')::boolean, v_all ->> 'note');
end $$;
revoke execute on function public.compensation_request_update_checked(uuid, uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.compensation_request_update_checked(uuid, uuid, jsonb, jsonb) to service_role;

-- ═══ 4. Coach rules ══════════════════════════════════════════════════════════

/* coach_rules_save, but it never overwrites what somebody else saved since: the rules, both limits, and the coach's own FIDE and spelling
   fields, which are in profiles. The coach's own page writes the free times of the same row (coach_own_availability_save). */
create or replace function public.coach_rules_save_checked(p_actor uuid, p_profile uuid, p_fields jsonb, p_limits jsonb default '{}'::jsonb,
                                                           p_seen jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_now     jsonb;
  v_profile jsonb;
  v_other   jsonb;
begin
  perform public.require_staff_actor(p_actor);
  select to_jsonb(c) into v_now from public.coach_scheduling c where c.profile_id = p_profile for update;
  if found then                                    -- no rules yet: nobody can have changed them; coach_rules_save makes the row
    select jsonb_build_object('name_keep_exact', p.name_keep_exact, 'fide_classical_id', p.fide_classical_id, 'fide_classical', p.fide_classical,
                              'fide_rapid_id', p.fide_rapid_id, 'fide_rapid', p.fide_rapid, 'fide_blitz_id', p.fide_blitz_id, 'fide_blitz', p.fide_blitz)
      into v_profile from public.profiles p where p.id = p_profile for update;
    v_other := app_private.form_stale_fields(v_now || coalesce(v_profile, '{}'::jsonb), p_seen, coalesce(p_fields, '{}'::jsonb) || coalesce(p_limits, '{}'::jsonb));
    if v_other <> '{}'::jsonb then return app_private.form_stale_answer(v_other); end if;
  end if;
  return public.coach_rules_save(p_actor, p_profile, p_fields, p_limits);
end $$;
revoke execute on function public.coach_rules_save_checked(uuid, uuid, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.coach_rules_save_checked(uuid, uuid, jsonb, jsonb, jsonb) to service_role;

/* The other writer of the same hours: the coach, on their own Profile page (coach_own_availability_save). A page opened before an Admin's
   change no longer puts the old hours back. Only the hours are compared and answered: the row also holds comments and limits that a coach
   must not see. */
create or replace function public.coach_own_availability_save_checked(p_actor uuid, p_availability jsonb, p_seen jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_now   jsonb;
  v_other jsonb;
begin
  if public.actor_role(p_actor) is not null
     and exists (select 1 from public.coach_profiles c where c.user_id = p_actor and c.coach_status = 'active') then
    select jsonb_build_object('general_availability', c.general_availability) into v_now
      from public.coach_scheduling c where c.profile_id = p_actor for update;
    if found then
      v_other := app_private.form_stale_fields(v_now, p_seen, jsonb_build_object('general_availability', p_availability));
      if v_other <> '{}'::jsonb then return app_private.form_stale_answer(v_other); end if;
    end if;
  end if;                                          -- not a coach now: coach_own_availability_save refuses
  return public.coach_own_availability_save(p_actor, p_availability);
end $$;
revoke execute on function public.coach_own_availability_save_checked(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.coach_own_availability_save_checked(uuid, jsonb, jsonb) to service_role;
