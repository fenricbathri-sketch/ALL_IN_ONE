-- ============================================================================
-- Clevermate: "Delete" of an account says why it is refused, truthfully (found in the live test of 2026-12-28)
--
-- An account whose classes ever had approved attendance is never deleted this way: those records stay (owner 2026-11-18).
-- When every one of them was reversed, the refusal still said that they "are counted in students' monthly quotas".
--
--   * account_delete   the same as in 20261227000000_force_delete.sql; only the message differs when nothing is counted.
--
-- The rule and the rights do not change. No row changes. Safe to run more than once.
-- ============================================================================

create or replace function public.account_delete(p_actor uuid, p_target uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_p public.profiles%rowtype; v_cp public.coach_profiles%rowtype; v_combo text;
  v_records int; v_counted int; v_classes int; v_logs int; v_reqs int;
begin
  if public.actor_role(p_actor) is distinct from 'super_admin' then
    raise exception 'Only a Super Admin can delete an account.' using errcode = '42501';
  end if;
  if p_target = p_actor then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', 'You cannot delete your own account.');
  end if;
  select * into v_p from public.profiles where id = p_target for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', 'Account not found.');
  end if;
  if p_target = public.owner_account_id() then
    return jsonb_build_object('ok', false, 'error', 'not_authorized', 'status', 403, 'message', 'The owner''s account can never be deleted.');
  end if;
  if v_p.role = 'super_admin' and p_actor is distinct from public.owner_account_id() then
    return jsonb_build_object('ok', false, 'error', 'not_authorized', 'status', 403, 'message', 'Only the owner can delete a Super Admin account.');
  end if;
  select * into v_cp from public.coach_profiles where user_id = p_target;
  if v_p.account_status = 'active' and not (v_p.role = 'coach' and coalesce(v_cp.coach_status, 'inactive') <> 'active') then
    return jsonb_build_object('ok', false, 'error', 'invalid_input',
      'message', 'Make the account inactive first (power icon), then delete it.');
  end if;
  select count(*), count(*) filter (where r.status = 'active') into v_records, v_counted from public.attendance_records r
  where r.coach_id = p_target or r.request_id in (select id from public.attendance_requests where coach_id = p_target);
  if v_records > 0 then
    return jsonb_build_object('ok', false, 'error', 'conflict', 'status', 409,
      'message', case when v_counted > 0
        then format('%s attendance record(s) of this account''s classes are counted in students'' monthly quotas and must stay. Keep the account inactive instead of deleting it.', v_counted)
        else format('%s attendance record(s) of this account''s classes were reversed. They count for no student, but they stay on record. Keep the account inactive instead of deleting it.', v_records) end);
  end if;
  v_combo := public.account_combo(p_target);
  select count(*) into v_classes from public.class_sessions where coach_id = p_target;
  select count(*) into v_logs from public.batches where user_id = p_target;
  select count(*) into v_reqs from public.attendance_requests where coach_id = p_target;
  perform public.write_audit(p_actor, case when v_p.role = 'coach' then 'coach.deleted' else 'account.deleted' end, 'profile', p_target::text,
    jsonb_build_object('module', 'people', 'page', case when v_p.role = 'coach' then 'Coaches' else 'Admins' end,
      'name', v_p.full_name, 'username', v_p.username, 'account_type', v_combo,
      'classes_kept_without_coach', v_classes, 'class_logs_removed', v_logs, 'attendance_requests_removed', v_reqs,
      'changes', jsonb_build_object('account', jsonb_build_object('from', v_p.full_name || ' (' || v_p.username || ')', 'to', null))));
  delete from public.attendance_requests where coach_id = p_target;
  delete from public.profiles where id = p_target;
  return jsonb_build_object('ok', true, 'classes', v_classes, 'class_logs', v_logs, 'requests', v_reqs, 'username', v_p.username, 'account_type', v_combo);
end $$;

revoke execute on function public.account_delete(uuid, uuid) from public, anon, authenticated;
grant execute on function public.account_delete(uuid, uuid) to service_role;
