-- Private notes ("My notes", owner request 2026-12-12): every signed-in person has ONE private plain-text note on their
-- home dashboard. Only its writer can ever read, change or clear it — no role, PIN, page lock, report, search, export,
-- audit page or API returns another person's note, not even to a Super Admin or the owner.
--
--   • public.private_notes: one row per account, deleted with the account (on delete cascade).
--   • RLS ON with ONE policy for every command: user_id = auth.uid().
--   • The server's secret (service-role) key is refused the table outright, so no server code path — export, purge,
--     search, a future bug — can read a note with it. The server reads and saves a note AS its writer (their own sign-in).
--   • note_save(p_body, p_expected_version) / note_clear(): auth.uid() only, never a user id from the browser; SECURITY
--     INVOKER, so the policy applies inside them too. A stale version saves nothing and returns the stored text.
--   • Plain text only: control characters are removed (new lines and tabs kept, \r\n → \n) by a trigger on every write,
--     so even a direct table write from a browser is cleaned. At most 20,000 characters.
--   • Not audited, and never in a log line: saves write no audit row (no note text anywhere outside this table).
--   • Not part of Clear all or the Force deletes' snapshots (app_private.purge_tables): a note is never copied anywhere;
--     it goes only when its account is deleted.
-- Additive and safe to run again.

create table if not exists public.private_notes (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  body       text not null default '' check (char_length(body) <= 20000),
  version    int  not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.private_notes enable row level security;
alter table public.private_notes force row level security;

drop policy if exists private_notes_own on public.private_notes;
create policy private_notes_own on public.private_notes for all
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.private_notes from public, anon, service_role;
grant select, insert, update, delete on public.private_notes to authenticated;

-- Plain text: drop C0 / C1 control characters except tab and new line; Windows / old-Mac line ends become \n.
create or replace function public.note_plain_text(p_body text)
returns text language sql immutable set search_path = '' as $$
  select regexp_replace(replace(replace(coalesce(p_body, ''), E'\r\n', E'\n'), E'\r', E'\n'),
                        E'[\\x01-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F-\\x9F]', '', 'g')
$$;

create or replace function app_private.private_notes_clean()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.body := public.note_plain_text(new.body);
  return new;
end $$;

drop trigger if exists private_notes_clean on public.private_notes;
create trigger private_notes_clean before insert or update on public.private_notes
  for each row execute function app_private.private_notes_clean();

-- (app_private stays closed to browsers: the cleaner is a harmless pure function in public; the trigger function is
-- called by the trigger, never by name)
revoke execute on function public.note_plain_text(text) from public, anon;
grant execute on function public.note_plain_text(text) to authenticated, service_role;
revoke execute on function app_private.private_notes_clean() from public, anon, authenticated;

-- Saves the caller's note when p_expected_version is the stored version (0 = never saved).
--   {ok, conflict:false, version, updated_at, unchanged}
--   {ok, conflict:true, body, version, updated_at}   the note changed elsewhere: nothing saved, the stored text returned
--   {ok:false, error:'too_long'}                      over 20,000 characters (after cleaning): nothing saved
create or replace function public.note_save(p_body text, p_expected_version int)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_uid  uuid := auth.uid();
  v_body text := public.note_plain_text(p_body);
  v_row  public.private_notes;
begin
  if v_uid is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if char_length(v_body) > 20000 then
    return jsonb_build_object('ok', false, 'error', 'too_long', 'status', 400, 'message', 'A note can hold at most 20,000 characters.');
  end if;
  insert into public.private_notes (user_id) values (v_uid) on conflict (user_id) do nothing;
  select * into v_row from public.private_notes where user_id = v_uid for update;
  if v_row.version is distinct from coalesce(p_expected_version, -1) then
    return jsonb_build_object('ok', true, 'conflict', true, 'body', v_row.body, 'version', v_row.version, 'updated_at', v_row.updated_at);
  end if;
  if v_row.body = v_body then
    return jsonb_build_object('ok', true, 'conflict', false, 'unchanged', true, 'version', v_row.version, 'updated_at', v_row.updated_at);
  end if;
  update public.private_notes set body = v_body, version = version + 1, updated_at = now()
   where user_id = v_uid
  returning * into v_row;
  return jsonb_build_object('ok', true, 'conflict', false, 'unchanged', false, 'version', v_row.version, 'updated_at', v_row.updated_at);
end $$;

-- Empties the caller's note (the "Clear note" button, after its confirm step).
create or replace function public.note_clear()
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_row public.private_notes;
begin
  if v_uid is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  insert into public.private_notes (user_id) values (v_uid) on conflict (user_id) do nothing;
  update public.private_notes set body = '', version = version + 1, updated_at = now()
   where user_id = v_uid
  returning * into v_row;
  return jsonb_build_object('ok', true, 'version', v_row.version, 'updated_at', v_row.updated_at);
end $$;

revoke execute on function public.note_save(text, int), public.note_clear() from public, anon, service_role;
grant execute on function public.note_save(text, int), public.note_clear() to authenticated;
