-- SCH-09 (full fix 2026-12-23): after a build, the engine sets aside the earlier changes that clash with the new plan. When
-- that check could not run, the plan is saved and the month's build summary says so (`clash_check: "failed"`), and Month
-- plans offers "Check again". This records a later check that worked: the summary loses the "not checked" mark and carries
-- the counts, with one audit row, in one transaction. A published month is never touched (it is repaired by the script that
-- re-publishes it); a month whose check is not marked failed is left as it is (a repeated press records nothing).

create or replace function public.schedule_month_clash_checked(p_actor uuid, p_month text, p_set_aside int, p_left int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_row public.schedule_months%rowtype;
begin
  perform public.require_staff_actor(p_actor);
  if p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'Month must be YYYY-MM.' using errcode = '22023'; end if;
  if p_set_aside is null or p_set_aside < 0 or p_left is null or p_left < 0 then
    raise exception 'The counts must be 0 or more.' using errcode = '22023';
  end if;
  select * into v_row from public.schedule_months where month = p_month for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_built', 'status', 404, 'message', format('%s has not been built.', p_month));
  end if;
  if v_row.state = 'locked' then
    return jsonb_build_object('ok', false, 'error', 'locked', 'status', 409,
      'message', format('%s is published and locked; nothing was changed.', p_month));
  end if;
  if coalesce(v_row.build_summary ->> 'clash_check', '') <> 'failed' then
    return jsonb_build_object('ok', true, 'recorded', false);
  end if;
  update public.schedule_months
     set build_summary = (v_row.build_summary - 'clash_check' - 'changes_set_aside' - 'changes_left')
                         || case when p_set_aside > 0 then jsonb_build_object('changes_set_aside', p_set_aside) else '{}'::jsonb end
                         || case when p_left > 0 then jsonb_build_object('changes_left', p_left) else '{}'::jsonb end,
         updated_at = now()
   where month = p_month;
  perform public.write_audit(p_actor, 'schedule.clash_checked', 'schedule_month', p_month,
    jsonb_build_object('module', 'schedule', 'page', 'Schedule · Month plans', 'month', p_month,
                       'changes_set_aside', p_set_aside, 'changes_left', p_left));
  return jsonb_build_object('ok', true, 'recorded', true, 'changes_set_aside', p_set_aside, 'changes_left', p_left);
end $$;

revoke execute on function public.schedule_month_clash_checked(uuid, text, int, int) from public, anon, authenticated;
grant execute on function public.schedule_month_clash_checked(uuid, text, int, int) to service_role;
