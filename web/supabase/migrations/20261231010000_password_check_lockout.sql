-- Security sweep 2026-12-06: the current-password checks get the same lockout as the PINs.
--
-- Changing your own password, the owner changing their login ID, and setting a page PIN with your login password all
-- re-check the current password on the server. Those checks had no per-person limit (only the 30-a-minute per-address limit
-- of the web server, which several addresses or server copies multiply). With an unattended signed-in browser someone
-- could keep guessing, and a right guess sets a new page PIN.
--
-- Now, like the deletion PIN and the page PINs: 5 wrong passwords within 15 minutes (counted since the last right one)
-- refuse every further check for that person for 15 minutes, a right password included. The attempt that locks is audited.
--
-- Every attempt is booked BEFORE the password is checked and counts as wrong until the server reports it right, so many
-- requests sent at once cannot run more than 5 guesses past the lock (one advisory lock per person keeps the count exact).
--
-- Accounts are kept by Clear all; a deleted account takes its rows with it (on delete cascade).

create table if not exists public.password_check_attempts (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  purpose      text not null,
  success      boolean not null default false,
  attempted_at timestamptz not null default now(),
  answered_at  timestamptz                       -- set once, by password_check_end
);
create index if not exists password_check_attempts_user_idx on public.password_check_attempts (user_id, attempted_at desc);
alter table public.password_check_attempts enable row level security;
revoke all on public.password_check_attempts from public, anon, authenticated;

/* Book one attempt, or refuse while locked: {ok, attempt} or {ok:false, error:'locked', status:429, retry_after, message}. */
create or replace function public.password_check_begin(p_actor uuid, p_purpose text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_last  timestamptz;
  v_fails int;
  v_fifth timestamptz;
  v_wait  int;
  v_id    bigint;
begin
  if p_actor is null or not exists (select 1 from public.profiles where id = p_actor) then
    raise exception 'Unknown account.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('clevermate.password_check:' || p_actor::text, 0));
  select max(attempted_at) into v_last from public.password_check_attempts where user_id = p_actor and success;
  select count(*) into v_fails from public.password_check_attempts
  where user_id = p_actor and not success
    and attempted_at > greatest(now() - interval '15 minutes', coalesce(v_last, '-infinity'));
  if v_fails >= 5 then
    -- the lock lifts when the 5th most recent wrong attempt is 15 minutes old
    select attempted_at into v_fifth from public.password_check_attempts
    where user_id = p_actor and not success
      and attempted_at > greatest(now() - interval '15 minutes', coalesce(v_last, '-infinity'))
    order by attempted_at desc offset 4 limit 1;
    v_wait := greatest(1, ceil(extract(epoch from (v_fifth + interval '15 minutes' - now())))::int);
    return jsonb_build_object('ok', false, 'error', 'locked', 'status', 429, 'retry_after', v_wait,
      'message', format('Too many wrong passwords. Try again in %s minute%s.', ceil(v_wait / 60.0)::int,
                        case when ceil(v_wait / 60.0)::int = 1 then '' else 's' end));
  end if;
  insert into public.password_check_attempts (user_id, purpose, success)
  values (p_actor, left(coalesce(nullif(btrim(p_purpose), ''), 'password'), 40), false)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'attempt', v_id);
end $$;

/* The server's answer for a booked attempt, given once: right → it stops counting; the 5th wrong one is audited. */
create or replace function public.password_check_end(p_actor uuid, p_attempt bigint, p_success boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_last  timestamptz;
  v_fails int;
  v_what  text;
begin
  perform pg_advisory_xact_lock(hashtextextended('clevermate.password_check:' || p_actor::text, 0));
  select purpose into v_what from public.password_check_attempts where id = p_attempt and user_id = p_actor and answered_at is null;
  if v_what is null then
    return jsonb_build_object('ok', true, 'counted', false);
  end if;
  if coalesce(p_success, false) then
    update public.password_check_attempts set success = true, answered_at = now() where id = p_attempt and user_id = p_actor;
    return jsonb_build_object('ok', true, 'counted', true);
  end if;
  update public.password_check_attempts set answered_at = now() where id = p_attempt and user_id = p_actor;
  select max(attempted_at) into v_last from public.password_check_attempts where user_id = p_actor and success;
  select count(*) into v_fails from public.password_check_attempts
  where user_id = p_actor and not success
    and attempted_at > greatest(now() - interval '15 minutes', coalesce(v_last, '-infinity'));
  if v_fails = 5 then
    perform public.write_audit(p_actor, 'security.password_lockout', 'profile', p_actor::text,
      jsonb_build_object('failed_attempts', v_fails, 'purpose', v_what));
  end if;
  return jsonb_build_object('ok', true, 'counted', true, 'failed_attempts', v_fails);
end $$;

revoke execute on function public.password_check_begin(uuid, text) from public, anon, authenticated;
revoke execute on function public.password_check_end(uuid, bigint, boolean) from public, anon, authenticated;
grant execute on function public.password_check_begin(uuid, text) to service_role;
grant execute on function public.password_check_end(uuid, bigint, boolean) to service_role;
