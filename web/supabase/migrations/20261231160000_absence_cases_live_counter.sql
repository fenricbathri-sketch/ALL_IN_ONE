-- Absences / On hold follow a decision made on another screen (MASTER_IMPLEMENTATION_PROMPT Part 8.2, 2026-12-15).
-- Additive and safe to run more than once.
--
-- Hold, Cancel and Reopen of a missed class change only public.absence_cases and write the attendance audit; none of the
-- live counters moved, so another Admin's Absences / On hold page and its make-up chart kept the old numbers until
-- something else changed. The cases belong to attendance: they move the same counter.

do $$ begin
  if to_regclass('public.absence_cases') is not null then
    drop trigger if exists bump_absence_cases_counter on public.absence_cases;
    create trigger bump_absence_cases_counter after insert or update or delete on public.absence_cases
      for each statement execute function public.bump_live_counter('attendance');
  end if;
end $$;
