"""A filled sample of the one Excel that starts an academy, for its own levels and batch types. Every name is made up."""
import calendar
import io
from datetime import date
from typing import List, Tuple

from app.config import SystemConfig, batch_type_config, level_id, main_batch_type
from app.engine.tournaments import excel_sunday_rule

STUDENTS = ["ARUN DEMO", "BHAVYA DEMO", "CHARAN DEMO", "DIVYA DEMO", "ESHAN DEMO", "FARAH DEMO", "ARUN DEMO", "HEMA DEMO", "ISHAN DEMO", "JAYA DEMO"]
COACHES = [("COACH ANAND", date(1990, 4, 12), "Coach"), ("COACH BEENA", date(1988, 9, 5), "Admin + Coach"), ("COACH CHITRA", date(1995, 2, 20), "Coach")]
# one line for each level of the sample: class days (0 = Monday), start, coach
PLAN: List[Tuple[Tuple[int, ...], str, int]] = [((0, 2), "05:00 PM", 0), ((1, 3), "05:00 PM", 0), ((0, 2), "06:00 PM", 1), ((1, 3), "06:00 PM", 1), ((4, 5), "06:00 PM", 2)]
DAY_NAMES = list(calendar.day_abbr)


def sample_workbook(year: int, month: int, config: SystemConfig) -> bytes:
    import openpyxl
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    levels = list(config.student_levels)[:len(PLAN)]
    kind = batch_type_config(main_batch_type(config), config)
    kinds = ", ".join(b.name for b in config.batch_types.values())
    month_name = f"{calendar.month_name[month]} {year}"
    wb = openpyxl.Workbook()

    def finish(ws, header_row: int, widths, freeze: str):
        for cell in ws[header_row]:
            cell.font, cell.fill = Font(bold=True, color="FFFFFF"), PatternFill("solid", fgColor="334155")
            cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        for i, w in enumerate(widths, 1):
            ws.column_dimensions[get_column_letter(i)].width = w
        ws.freeze_panes = freeze

    how = wb.active
    how.title = "How to fill"
    for row in [
        ("Rule", "Example"),
        ("Fill 3 sheets: 1 Students, 2 Coaches, 3 Schedule. One file is for one month.", month_name),
        ("All names in this file are made up. Delete them and write your own.", None),
        ("Nothing is saved when you upload: the app first shows what it found, and you press Save.", None),
        ("Write a name the same way in every sheet. Small or capital letters do not matter.", "ARUN DEMO = Arun Demo"),
        ("Give every student a different ID. Empty = the app gives one. Two students with the same name both need an ID.", "ARUN DEMO: DEMO01 and DEMO07"),
        ("Date of birth: fill it for every student and coach. It tells two people with the same name apart.", "14-Mar-2014"),
        ("Level: one of the academy's levels.", levels[-1] if levels else None),
        ("Batch type: one of the academy's.", kinds),
        ("Monthly classes: only when this student is different. Empty = the number in Settings.", "12, 4 or empty"),
        ("Free times: when the student or coach CAN come. Used for make-up classes. Empty = not free that day.", "5 PM - 8 PM"),
        ("Designation (coaches) is information only. The Super Admin gives logins and rights in the app.", "Coach"),
        ("Levels (coaches): the levels they teach. Levels they teach in the Schedule are added by the app.", "1, 2"),
        ("Schedule: one row per student. Under each date write the class time and the coach. No class = leave both empty.", "05:00 PM | COACH ANAND"),
        ("The same date, time and coach = the same class.", "ARUN DEMO and BHAVYA DEMO"),
        *([("Sunday: 2 or more students at one time with one coach = a tournament. Any coach may run it, and the months built after this one "
            "keep that coach and time.", "11:00 AM | COACH BEENA")] if excel_sunday_rule(f"{year:04d}-{month:02d}", config) else []),
    ]:
        how.append(row)
    finish(how, 1, [95, 34], "A2")
    for row in how.iter_rows(min_row=2):
        row[0].alignment = Alignment(wrap_text=True, vertical="top")

    st = wb.create_sheet("1 Students")
    st.append(["Student Name", "Student ID", "Date of Birth", "Level", "Batch Type", "Monthly Classes (optional)", *DAY_NAMES])
    co = wb.create_sheet("2 Coaches")
    co.append(["Coach Name", "Date of Birth", "Designation", "Levels", *DAY_NAMES])
    sc = wb.create_sheet("3 Schedule")
    days = [date(year, month, d) for d in range(1, calendar.monthrange(year, month)[1] + 1)]
    sc.append(["", ""] + [x for d in days for x in (calendar.day_name[d.weekday()], "")])
    sc.append(["Student Name", "Student ID"] + [f"{d.day}-{calendar.month_abbr[month]} {w}" for d in days for w in ("Time", "Coach")])

    for i in range(2 * len(levels)):
        at, (weekdays, start, coach) = i // 2, PLAN[i // 2]
        extra = 4 if i == 5 else None                                  # FARAH also comes on Fridays: 12 classes
        fewer = i == 7                                                 # HEMA comes once a week: 4 classes
        mine = [d for d in days if d.weekday() in (weekdays[:1] if fewer else weekdays) or d.weekday() == extra][:12]
        own = len(mine) if fewer or extra is not None else None
        code = f"DEMO{i + 1:02d}"
        free = ["4 PM - 8 PM" if d in weekdays or d in (5, extra) else None for d in range(7)]
        st.append([STUDENTS[i], code, date(2013 + i % 5, i + 1, 2 * i + 1), levels[at], kind.name, own, *free])
        cells = [x for d in days for x in ((start, COACHES[coach][0]) if d in mine else (None, None))]
        sc.append([STUDENTS[i], code, *cells])
    for n, (name, born, job) in enumerate(COACHES):
        taught = [level_id(levels[k], config) or k + 1 for k in range(len(levels)) if PLAN[k][2] == n]
        if taught:
            co.append([name, born, job, ", ".join(map(str, taught)), *(["4 PM - 9 PM"] * 6), None])
    for ws, col in ((st, "C"), (co, "B")):
        for cell in ws[col][1:]:
            cell.number_format = "DD-MMM-YYYY"
    finish(st, 1, [20, 13, 15, 16, 14, 17] + [13] * 7, "C2")
    finish(co, 1, [20, 15, 18, 12] + [13] * 7, "B2")
    finish(sc, 2, [20, 13] + [11, 16] * len(days), "C3")
    for cell in sc[1]:
        cell.font = Font(bold=True)
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()
