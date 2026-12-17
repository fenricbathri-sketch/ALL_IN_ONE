-- ============================================================================
-- Dynamic academy, step 8: the setup wizard (docs/features/14_dynamic_academy_config.md §4)
--
--   public.academy_setup_state()   may the wizard still be used, and was it finished?
--   public.academy_setup_apply()   saves the whole configuration with the names of the levels, in one transaction
--
-- Only for an academy without current students: the wizard replaces levels, batch types and hours together, so it can
-- never write over an academy that works. Settings change one thing at a time and show what it affects.
-- New functions only; no data changes. Safe to run more than once.
-- ============================================================================

create or replace function public.academy_setup_state()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'setup_done', s.setup_done,
    'can_apply', not exists (select 1 from public.students x where x.status = 'current'))
  from public.academy_settings s where s.id = 1
$$;

/*
 * Super Admin only. The document is the one academy_config_save takes, except that the name of a level that exists is
 * changed too (a save in Settings leaves names to Curriculum). Every new name is a curriculum version and an audit line,
 * as public.curriculum_rename_level does. Whatever the save refuses, nothing is renamed.
 */
create or replace function public.academy_setup_apply(p_actor uuid, p jsonb, p_expected_version bigint, p_confirm_hash text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_err    jsonb;
  v_result jsonb;
  v_ver    int;
  v_l      record;
begin
  if public.actor_role(p_actor) is distinct from 'super_admin' then
    raise exception 'Super Admins only.' using errcode = '42501';
  end if;
  perform 1 from public.academy_settings where id = 1 for update;
  if not (public.academy_setup_state() ->> 'can_apply')::boolean then
    return jsonb_build_object('ok', false, 'error', 'has_students', 'status', 409,
      'message', 'This academy already has students, so the setup can''t replace its settings. Change them in Settings, Academy configuration.');
  end if;
  v_err := public.academy_config_errors(app_private.cfg_complete(p));
  if v_err = '{}'::jsonb then        -- two levels that exist may have had the same name; the check above leaves those alone
    select coalesce(jsonb_object_agg('levels.' || d.num || '.name', format('"%s" is also the name of another level.', d.name)), '{}'::jsonb) into v_err
    from (select x ->> 'number' num, btrim(x ->> 'name') as name, count(*) over (partition by lower(btrim(x ->> 'name'))) times
          from jsonb_array_elements(p -> 'levels') x) d
    where d.times > 1;
  end if;
  if v_err <> '{}'::jsonb then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'status', 422, 'message', 'Some settings are invalid.', 'details', v_err);
  end if;

  begin
    for v_l in
      select l.level_number, l.name as old_name, btrim(x ->> 'name') as new_name
      from jsonb_array_elements(p -> 'levels') x
      join public.curriculum_levels l on l.level_number = (x ->> 'number')::int
      where l.name <> btrim(x ->> 'name') order by l.level_number
    loop
      update public.curriculum_state set version = version + 1, updated_by = p_actor, updated_at = now() where id = 1 returning version into v_ver;
      insert into public.curriculum_versions (version, action, summary, details, changed_by)
      values (v_ver, 'level_renamed', format('Level %s renamed: "%s" → "%s"', v_l.level_number, v_l.old_name, v_l.new_name),
              jsonb_build_object('level_number', v_l.level_number, 'from', v_l.old_name, 'to', v_l.new_name), p_actor);
      perform public.write_audit(p_actor, 'curriculum.level_renamed', 'curriculum', v_ver::text,
        jsonb_build_object('summary', format('Level %s renamed: "%s" → "%s"', v_l.level_number, v_l.old_name, v_l.new_name), 'version', v_ver,
                           'level_number', v_l.level_number, 'from', v_l.old_name, 'to', v_l.new_name));
      update public.curriculum_levels set name = v_l.new_name, updated_by = p_actor, updated_at = now() where level_number = v_l.level_number;
    end loop;
    v_result := public.academy_config_save(p_actor, p, p_expected_version, p_confirm_hash, 'Setup of the academy');
    if not (v_result ->> 'ok')::boolean then
      raise exception using errcode = 'CM001', message = 'setup not saved';
    end if;
  exception when sqlstate 'CM001' then
    return v_result;                -- the names above are taken back with this block
  end;
  return v_result;
end $$;

revoke all on function public.academy_setup_state(), public.academy_setup_apply(uuid, jsonb, bigint, text) from public, anon, authenticated;
grant execute on function public.academy_setup_state(), public.academy_setup_apply(uuid, jsonb, bigint, text) to service_role;
