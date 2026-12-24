-- ============================================================================
-- Clevermate: one press of "Mark paid" / "Add instalment" records one payment (QA finding LOG-001, 2026-12-24)
--
-- When the answer to a payment got lost on a weak network and the admin pressed again, "Add instalment" recorded the same
-- money twice: the database could not tell a second try from a second instalment. The Fees page now sends one key for each
-- payment window that is opened.
--
--   * fee_payments.request_key   the key of the window that made the row (empty for older payments and callers without a key)
--   * fees_record_payment        the same as in 20261231235000 plus p_request_key, last and optional, so the web app from
--                                before keeps working. A key that already made this payment gives it back and records
--                                nothing. The same key with other details, or for a payment undone since, is refused.
--
-- Two instalments of the same amount stay possible: each window has its own key. No row changes. Safe to run more than once.
-- ============================================================================

alter table public.fee_payments add column if not exists request_key uuid;
create unique index if not exists fee_payments_request_key on public.fee_payments (request_key) where request_key is not null;

drop function if exists public.fees_record_payment(uuid, uuid, integer, integer, numeric, date, text, boolean);

create or replace function public.fees_record_payment(p_actor uuid, p_student uuid, p_year integer, p_month integer, p_amount numeric,
  p_paid_on date, p_remarks text, p_new_instalment boolean, p_request_key uuid default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  v_fee numeric; v_amount numeric := p_amount; v_n int; v_id uuid; v_exists int;
  v_today   date := (now() at time zone (select public.academy_tz()))::date;
  v_remarks text := left(nullif(btrim(coalesce(p_remarks, '')), ''), 500);
  v_seen    public.fee_payments%rowtype;
begin
  perform public.fees_require(p_actor);
  if p_year not between 2000 and 2200 or p_month not between 1 and 12 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', 'Invalid month.');
  end if;
  if not exists (select 1 from public.students where id = p_student) then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'status', 404, 'message', 'Student not found.');
  end if;
  if p_paid_on is not null and p_paid_on > v_today + 1 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', 'The payment date cannot be in the future.');
  end if;
  -- Serialise payments of one student (two admins clicking the same cell, or one press sent twice).
  perform 1 from public.students where id = p_student for update;
  if p_request_key is not null then
    select * into v_seen from public.fee_payments where request_key = p_request_key;
    if found then
      if v_seen.student_id = p_student and v_seen.year = p_year and v_seen.month = p_month and v_seen.status = 'active'
         and (p_amount is null or v_seen.amount = round(p_amount, 2)) and (p_paid_on is null or v_seen.paid_on = p_paid_on)
         and v_seen.remarks is not distinct from v_remarks then
        return jsonb_build_object('ok', true, 'id', v_seen.id, 'instalment_no', v_seen.instalment_no, 'amount', v_seen.amount, 'already_recorded', true);
      end if;
      return jsonb_build_object('ok', false, 'error', 'conflict', 'status', 409, 'message', case when v_seen.status = 'voided'
        then 'This payment was saved and then undone. Close this window and open the month again to record a new one.'
        else 'This payment was already saved with other details. Close this window and open the month again to see it.' end);
    end if;
  end if;
  select count(*) into v_exists from public.fee_payments where student_id = p_student and year = p_year and month = p_month and status = 'active';
  if v_exists > 0 and not coalesce(p_new_instalment, false) then
    return jsonb_build_object('ok', false, 'error', 'conflict', 'status', 409,
      'message', 'This month already has a payment. Record it as a further instalment, or edit the existing payment.');
  end if;
  v_fee := public.fee_for_month(p_student, p_year, p_month);
  if v_amount is null then
    if v_fee is null then
      return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', 'Enter the amount (no monthly fee is set for this student).');
    end if;
    v_amount := case when v_exists > 0 then greatest(v_fee - coalesce((select sum(amount) from public.fee_payments where student_id = p_student and year = p_year and month = p_month and status = 'active'), 0), 0) else v_fee end;
  end if;
  if v_amount < 0 or v_amount > 10000000 then
    return jsonb_build_object('ok', false, 'error', 'invalid_input', 'message', 'Enter an amount of 0 or more.');
  end if;
  select coalesce(max(instalment_no), 0) + 1 into v_n from public.fee_payments where student_id = p_student and year = p_year and month = p_month and status = 'active';
  insert into public.fee_payments (student_id, year, month, instalment_no, amount, paid_on, remarks, created_by, updated_by, request_key)
  values (p_student, p_year, p_month, v_n, round(v_amount, 2), coalesce(p_paid_on, v_today), v_remarks, p_actor, p_actor, p_request_key)
  returning id into v_id;
  perform public.fee_log(p_actor, 'payment_recorded', p_student, p_year, p_month, v_id, null,
    jsonb_build_object('amount', round(v_amount, 2), 'paid_on', coalesce(p_paid_on, v_today), 'instalment_no', v_n), null);
  return jsonb_build_object('ok', true, 'id', v_id, 'instalment_no', v_n, 'amount', round(v_amount, 2));
end $function$;

revoke execute on function public.fees_record_payment(uuid, uuid, integer, integer, numeric, date, text, boolean, uuid) from public, anon, authenticated;
grant execute on function public.fees_record_payment(uuid, uuid, integer, integer, numeric, date, text, boolean, uuid) to service_role;
