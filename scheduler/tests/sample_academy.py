"""
A made-up academy for the tests that need many students with a full month of classes. Everything is computed here: no data
file, no real or anonymised people, and no fixed month (sample_schedule() takes any month).

The classes follow the rules (qualified coach, working windows, daily caps, class sizes, one class a day per student).
"""
import calendar
import datetime
from collections import defaultdict
from functools import lru_cache

WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
# (level, batch type, students, classes a week)
GROUPS = [
    ("Basic 1", "G", 6, 2), ("Basic 1", "L", 2, 2), ("Basic 1", "I", 1, 2),
    ("Basic 2", "G", 8, 3), ("Basic 2", "L", 3, 2), ("Basic 2", "I", 1, 2), ("Basic 2", "I", 1, 1),
    ("Beginner 1", "G", 8, 3), ("Beginner 1", "G", 8, 3), ("Beginner 1", "G", 8, 2), ("Beginner 1", "G", 5, 2),
    ("Beginner 1", "L", 3, 2), ("Beginner 1", "L", 3, 2), ("Beginner 1", "I", 1, 2), ("Beginner 1", "I", 1, 2), ("Beginner 1", "I", 1, 1),
    ("Beginner 2", "G", 8, 3), ("Beginner 2", "G", 8, 2), ("Beginner 2", "L", 2, 2), ("Beginner 2", "I", 1, 2),
    ("Early Intermediate 1", "G", 8, 2), ("Early Intermediate 1", "G", 6, 2), ("Early Intermediate 1", "L", 3, 2),
    ("Early Intermediate 2", "G", 8, 2), ("Early Intermediate 2", "L", 2, 2), ("Early Intermediate 2", "I", 1, 2),
    ("Intermediate 1", "G", 4, 2), ("Intermediate 1", "I", 1, 2), ("Intermediate 2", "G", 6, 2), ("Intermediate 2", "L", 2, 2),
    ("Intermediate 2", "I", 1, 1),
]


@lru_cache(maxsize=1)
def _weekly_plan():
    """[(group no, level, batch type, [student records], [(weekday, start, coach)])]"""
    from app.config import SystemConfig, is_non_teaching_staff
    from app.engine.time_utils import allowed_start_slots, coach_daily_cap, coach_window_allows
    from app.models.student import StudentModel
    cfg = SystemConfig()
    busy, per_day, load = set(), defaultdict(int), defaultdict(int)
    plan, n = [], 0
    for g, (level, b_type, size, per_week) in enumerate(GROUPS, start=1):
        students = []
        for _ in range(size):
            n += 1
            students.append({"student_id": f"SMP{n:04d}", "student_name": f"Sample Student {n}", "student_level": level,
                             "batch_type": b_type, "batch": f"{b_type} {level}", "rating": 800.0 + n, "required_classes": 12,
                             "planned_classes": 12, "level_unresolved": False, "batch_type_unresolved": False})
        probe = StudentModel(**students[0])
        slots = []
        for k in range(6):
            day = WEEKDAYS[(g + 2 * k) % 6]
            if len(slots) == per_week or any(s[0] == day for s in slots):
                continue
            options = [(load[c], i, start, c) for start in allowed_start_slots(probe, day, cfg)
                       for i, c in enumerate(cfg.coach_priority[level])
                       if not is_non_teaching_staff(c) and coach_window_allows(c, day, start, cfg)
                       and (c, day, start) not in busy and per_day[c, day] < (coach_daily_cap(c, day, cfg) or 0)]
            if options:
                _, _, start, coach = min(options)
                busy.add((coach, day, start))
                per_day[coach, day] += 1
                load[coach] += 1
                slots.append((day, start, coach))
        assert slots, f"no room for sample group {g}"
        plan.append((g, level, b_type, students, slots))
    return plan


def sample_schedule(year=2026, month=10):
    """(students, classes, entries): entries = {(date, time, coach, student_id)}."""
    students, classes, entries = [], [], set()
    for _, level, b_type, members, slots in _weekly_plan():
        count = 0
        for d in range(1, calendar.monthrange(year, month)[1] + 1):
            date = datetime.date(year, month, d)
            for day, start, coach in slots:
                if date.strftime("%A") != day:
                    continue
                count += 1
                classes.append({
                    "class_id": f"CLS_{date}_{coach}_{start.replace(':', '').replace(' ', '')}", "date": date.isoformat(), "day": day,
                    "time_slot": start, "coach_name": coach, "student_level": level, "batch_name": level, "batch_type": b_type,
                    "student_ids": [s["student_id"] for s in members], "student_names": [s["student_name"] for s in members],
                    "warnings": [], "is_manual_override": True})
                entries |= {(date.isoformat(), start, coach, s["student_id"]) for s in members}
        for s in members:
            students.append(dict(s, required_classes=count, planned_classes=count))
    classes.sort(key=lambda c: (c["date"], c["time_slot"], c["coach_name"]))
    return students, classes, entries


def sample_coaches():
    """Coach records of the teaching coaches."""
    from app.config import is_non_teaching_staff
    from app.engine.rule_engine import COACH_REFERENCE
    return [{"coach_name": name, "levels_handled": info.get("levels", []), "monthly_capacity_min": info.get("monthly_min") or 30,
             "monthly_capacity_max": info.get("monthly_max") or 100, "is_active": True,
             "qualified_levels_priority": {lvl: i + 1 for i, lvl in enumerate(info.get("levels", []))}}
            for name, info in COACH_REFERENCE.items() if not is_non_teaching_staff(name)]


def install_sample(year=2026, month=10):
    """Saves the sample month as an uploaded schedule, with its batches and coaches, unless the month already has one."""
    from app.constants.batch_naming import allocate_students_to_subdivisions
    from app.storage.database import (
        get_active_baseline_db, load_master_batches_db, load_master_data_db, save_all_master_batches_db, save_baseline_db,
        save_single_coach_db)
    key = f"{year}-{month:02d}"
    if not get_active_baseline_db(key):
        students, classes, _ = sample_schedule(year, month)
        save_baseline_db({
            "month": key, "version": 1, "status": "Active", "file_name": f"Sample_{key}.xlsx", "uploaded_by": "Admin",
            "student_count": len(students), "class_count": len(classes), "student_class_count": sum(len(c["student_ids"]) for c in classes),
            "students_data": students, "classes_data": classes, "baseline_exceptions": [],
            "validation_report": {"blocking": [], "baseline_exceptions": [], "info": []}, "created_at": f"{key}-01 12:00:00"})
    if not load_master_batches_db():
        save_all_master_batches_db(allocate_students_to_subdivisions(sample_schedule(year, month)[0])[0])
    if not load_master_data_db().get("coaches"):
        for c in sample_coaches():
            save_single_coach_db(c)
