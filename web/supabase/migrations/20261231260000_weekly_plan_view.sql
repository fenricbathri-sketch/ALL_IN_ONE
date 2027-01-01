-- ─────────────────────────────────────────────────────────────────────────────
-- Absolute Weekly Schedule, step L3f (docs/features/17_absolute_weekly_schedule.md, sections 8, 10 and 16, "Built for L3f").
-- One view through which the engine will read the fixed week. Nothing reads it yet (step L4). No table, row or value changes.
-- Safe to run more than once.
--
-- One row = one place of a student beside one term of the same class, in the engine's names. So a class with two terms and two
-- places has four rows; `class_id`, `term_id` and `place_id` say which parts belong together.
--   * Nothing is left out, or the month could not be made again from it: a class without students (place columns empty), a term
--     without a coach ("Coach needed"), rows that ended, and rows that never ran (the last day is the day before the first one:
--     the maker knows them).
--   * term_id is empty: a class without any term. No rule of the tables forbids it, so its students would be lost without a word.
--     The reader has to name this class as a problem, too.
--   * student_id is empty while place_id is not: a student without a student code (no batch type yet). The engine cannot know them; the reader has to
--     name this place as a problem, never skip it without a word.
--   * coach_id is there although coach is empty: an account without a place in the engine. The same rule.
--   * Codes only: no name, no contact, no reason an Admin wrote (`allowed` stays with the server).
-- A new column may only be added at the end (create or replace view).
-- ─────────────────────────────────────────────────────────────────────────────

create or replace view scheduler.weekly_plan as
  select c.id::text                              as class_id,
         c.kind,
         bt.engine_code                          as batch_type,         -- empty for a tournament
         c.batch_id,
         c.revision,
         t.id::text                              as term_id,
         t.weekday::int                          as weekday,            -- 0 = Monday
         to_char(t.start_time, 'HH24:MI')        as start,
         t.minutes::int                          as minutes,
         t.coach_id::text                        as coach_id,
         cs.engine_key                           as coach,
         t.level_from::int                       as level_from,
         t.level_to::int                         as level_to,
         to_char(t.valid_from, 'YYYY-MM-DD')     as term_first,
         to_char(t.valid_to, 'YYYY-MM-DD')       as term_last,          -- empty = no end
         w.id::text                              as place_id,
         s.student_code                          as student_id,
         w.weeks::int                            as weeks,              -- 1st = 1, 2nd = 2, 3rd = 4, 4th = 8
         to_char(w.valid_from, 'YYYY-MM-DD')     as place_first,
         to_char(w.valid_to, 'YYYY-MM-DD')       as place_last,
         w.started_as,
         w.ended_as,
         w.previous_id::text                     as previous_place_id
  from public.weekly_classes c
  left join public.weekly_class_terms t on t.class_id = c.id
  left join public.academy_batch_types bt on bt.code = c.batch_type
  left join public.coach_scheduling cs on cs.profile_id = t.coach_id
  left join public.weekly_times w on w.class_id = c.id
  left join public.students s on s.id = w.student_id;

comment on view scheduler.weekly_plan is 'The fixed week (Absolute Weekly Schedule) in the engine''s names: one row for each place beside each term of its class. Only to read.';

revoke all on scheduler.weekly_plan from public, anon, authenticated, service_role;
grant select on scheduler.weekly_plan to service_role;
do $$ begin
  revoke all on scheduler.weekly_plan from scheduler_engine;
  grant select on scheduler.weekly_plan to scheduler_engine;
exception when undefined_object then
  raise notice 'scheduler_engine missing (%); grant manually.', sqlerrm;
end $$;
