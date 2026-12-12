-- Live charts, completion pass (UI_REDESIGN_PROMPT.md section 3, 2026-12-12): Contacts → Coaches (completeness chart,
-- birthdays) follows the `accounts` counter, but staff contact edits moved no counter, so the page never saw another
-- person's edit. A statement trigger now bumps `accounts` (version numbers only, no data). Its own file so a database
-- that already ran 20261231070000 still gets it. Additive and safe to run more than once.

do $$
begin
  if to_regclass('public.staff_contacts') is not null then
    drop trigger if exists bump_accounts_counter on public.staff_contacts;
    create trigger bump_accounts_counter after insert or update or delete on public.staff_contacts
      for each statement execute function public.bump_live_counter('accounts');
  end if;
end $$;
