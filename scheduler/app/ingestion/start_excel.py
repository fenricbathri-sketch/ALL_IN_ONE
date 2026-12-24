"""The one Excel that starts an academy: How to fill, Students, Coaches, Schedule (docs/PLAN_excel_start_2026-12-21.md).

Only reads: what each sheet says, row by row, and what cannot be read. Who a person is (known, new, unclear) is decided by the
web server, which knows the dates of birth; nothing is saved here. Sheets are found by their headings, never by their place or
name, and a file where two sheets could be the same one is refused instead of guessed.
"""
import calendar
import io
import re
from datetime import date, datetime, time
from typing import Any, Dict, List, Optional, Tuple

import openpyxl

from openpyxl.utils import get_column_letter
from app.config import SystemConfig, active_config, batch_type_in, level_id
from app.engine.time_utils import parse_time_to_minutes
from app.ingestion.excel_parser import UNKNOWN_LEVEL, normalize_student_level

DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
_MONTHS = {m.lower(): i for i, m in enumerate(calendar.month_abbr) if m}
_DATE_RE = re.compile(r"^\s*(\d{1,2})[-/ ]([A-Za-z]{3})[A-Za-z]*(?:[-/ ,]+(\d{4}))?\b")
MAX_ROWS, MAX_COLS, HEADER_ROWS = 5000, 400, 15


def _text(v: Any) -> str:
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        v = int(v)                                     # an ID typed as a number: 101, not 101.0
    return re.sub(r"\s+", " ", str(v)).strip()


def _day_month(v: Any) -> Optional[Tuple[int, int, Optional[int]]]:
    if isinstance(v, (datetime, date)):
        return v.day, v.month, v.year
    m = _DATE_RE.match(_text(v))
    if not m or m.group(2).lower() not in _MONTHS:
        return None
    return int(m.group(1)), _MONTHS[m.group(2).lower()], int(m.group(3)) if m.group(3) else None


def _hhmm(minutes: int) -> str:
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def _clock(v: Any) -> Optional[int]:
    if isinstance(v, (time, datetime)):
        return v.hour * 60 + v.minute
    return parse_time_to_minutes(_text(v))


def read_windows(v: Any) -> Optional[List[List[str]]]:
    """'4 PM - 8 PM, 9 PM - 10 PM' -> [['16:00', '20:00'], ...]; [] for an empty box; None when it cannot be read."""
    text = _text(v)
    if not text or text.lower() in ("-", "no", "none", "not available", "off"):
        return []
    out = []
    for part in re.split(r"[,;&\n]| and ", text):
        ends = re.split(r"\s*(?:-|–|—|\bto\b)\s*", part.strip(), flags=re.I)
        if len(ends) != 2:
            return None
        first, last = (parse_time_to_minutes(e) for e in ends)
        if first is None and last is not None and re.fullmatch(r"\d{1,2}(?:[:.]\d{2})?", ends[0]):
            half = re.search(r"(AM|PM)", ends[1], re.I)            # "4 - 8 PM"
            first = parse_time_to_minutes(f"{ends[0]} {half.group(1)}") if half else None
        if first is None or last is None or first >= last:
            return None
        out.append([_hhmm(first), _hhmm(last)])
    return sorted(out)


def read_birth_date(v: Any) -> Tuple[Optional[str], bool]:
    """(ISO date or None, readable)."""
    if v is None or not _text(v):
        return None, True
    if isinstance(v, (datetime, date)):
        d = v.date() if isinstance(v, datetime) else v
        return d.isoformat(), True
    text = _text(v)
    for fmt in ("%d-%b-%Y", "%d %b %Y", "%d-%B-%Y", "%d %B %Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(text, fmt).date().isoformat(), True
        except ValueError:
            continue
    return None, False                                 # 03/04/2014 could be two days: never guessed


def _past_limits(ws) -> Tuple[Optional[int], Optional[int]]:
    """APP-09: the first row past MAX_ROWS and the first column past MAX_COLS that hold a value (None = none). Walks only the
    cells the file itself holds (openpyxl keeps them in ws._cells), so a formatting-only tail to row 1,048,576 costs nothing."""
    if (ws.max_row or 0) <= MAX_ROWS and (ws.max_column or 0) <= MAX_COLS:
        return None, None
    row = col = None
    for (r, c), cell in getattr(ws, "_cells", {}).items():
        if (r > MAX_ROWS or c > MAX_COLS) and _text(cell.value):
            if r > MAX_ROWS:
                row = r if row is None else min(row, r)
            if c > MAX_COLS:
                col = c if col is None else min(col, c)
    return row, col


class _Sheet:
    def __init__(self, ws):
        self.title = ws.title
        self.past_row, self.past_col = _past_limits(ws)
        self.rows = [list(r) for r in ws.iter_rows(min_row=1, max_row=min(ws.max_row or 1, MAX_ROWS), max_col=min(ws.max_column or 1, MAX_COLS), values_only=True)]
        self.header = None
        self.kind: Optional[str] = None
        self.dates: Dict[int, Tuple[int, int, Optional[int]]] = {}
        for i, row in enumerate(self.rows[:HEADER_ROWS]):
            heads = [_text(c).lower() for c in row]
            student, coach = any(h in ("student name", "student", "name of student") for h in heads), any(h in ("coach name", "name of coach") for h in heads)
            if not student and not coach:
                continue
            dates = {c: d for c, v in enumerate(row) if (d := _day_month(v)) and "coach" not in _text(v).lower()}
            self.header, self.heads = i, heads
            self.kind = "schedule" if student and dates else "students" if student else "coaches"
            self.dates = dates
            break

    def col(self, *words: str) -> Optional[int]:
        """The first column whose heading has one of the words (the most exact word first)."""
        for w in words:
            for c, h in enumerate(self.heads):
                if c not in self.dates and (h == w or (len(w) > 3 and w in h)):
                    return c
        return None

    def body(self):
        for i in range(self.header + 1, len(self.rows)):
            if any(_text(c) for c in self.rows[i]):
                yield i + 1, self.rows[i]


def _month_of(sheet: _Sheet, today: date) -> Tuple[Optional[Tuple[int, int]], Optional[str]]:
    """The schedule's year and month. '1-Feb' has no year: the row of weekdays above it says which one, else the nearest."""
    months = {m for _, m, _ in sheet.dates.values()}
    if len(months) != 1:
        return None, "The dates of the Schedule sheet are not all in one month. Use one file for one month."
    month, years = months.pop(), {y for _, _, y in sheet.dates.values() if y}
    if len(years) > 1:
        return None, "The dates of the Schedule sheet are not all in one year."
    if any(d > calendar.monthrange(2028, month)[1] for d, _, _ in sheet.dates.values()):
        return None, "The Schedule sheet has a date that does not exist."
    named = {}
    if sheet.header:
        for c, (d, _, _) in sheet.dates.items():
            w = _text(sheet.rows[sheet.header - 1][c]).lower()[:3] if c < len(sheet.rows[sheet.header - 1]) else ""
            if w in DAYS:
                named[d] = DAYS.index(w)
    if years:                                          # Excel turns "1-Feb" into this year's date by itself: the weekdays must agree
        year = years.pop()
        last = calendar.monthrange(year, month)[1]
        if any(d > last or date(year, month, d).weekday() != w for d, w in named.items()):
            return None, f"The dates of the Schedule sheet say {calendar.month_name[month]} {year}, but the weekdays above them do not fit. Correct the year of the dates."
        return (year, month), None
    near = sorted(range(today.year - 2, today.year + 3), key=lambda y: abs((y * 12 + month) - (today.year * 12 + today.month)))
    for y in near:
        last = calendar.monthrange(y, month)[1]
        if all(d <= last and date(y, month, d).weekday() == w for d, w in named.items()):
            return (y, month), None
    return None, "The weekdays above the dates of the Schedule sheet do not fit the dates."


def _free_times(sheet: _Sheet, row: list, no: int, who: str, problems: list) -> Dict[str, Any]:
    """free: weekday -> windows; free_unread: the days that cannot be read, so what the app knows of them stays."""
    out, unread = {}, []
    for i, d in enumerate(DAYS):
        c = next((c for c, h in enumerate(sheet.heads) if h in (d, calendar.day_name[i].lower())), None)
        if c is None:
            continue
        windows = read_windows(row[c])
        if windows is None:
            unread.append(str(i))
            problems.append({"sheet": sheet.title, "row": no, "text": f"{who}: the free time “{_text(row[c])}” on {calendar.day_name[i]} cannot be read. Write it like 4 PM - 8 PM.", "stops": False})
        elif windows:
            out[str(i)] = windows
    return {"free": out, "free_unread": unread}


def read_start_excel(content: bytes, today: date, config: Optional[SystemConfig] = None) -> Dict[str, Any]:
    cfg = config or active_config()
    problems: List[Dict[str, Any]] = []
    out: Dict[str, Any] = {"month": None, "students": [], "coaches": [], "schedule": [], "problems": problems}

    def stop(text: str, sheet: str = "", row: Optional[int] = None):
        problems.append({"sheet": sheet, "row": row, "text": text, "stops": True})

    try:
        wb = openpyxl.load_workbook(io.BytesIO(content), data_only=True, read_only=False)
    except Exception:
        stop("This file cannot be opened as Excel. Save it as .xlsx and try again.")
        return out
    found: Dict[str, _Sheet] = {}
    for ws in wb.worksheets:
        s = _Sheet(ws)
        if not s.kind:
            continue
        # APP-09: never a part of a sheet: data past what is read stops the file, before anything is checked or saved
        if s.past_row:
            stop(f"“{s.title}” has data past row {MAX_ROWS:,} (first at row {s.past_row:,}). The import reads at most {MAX_ROWS:,} rows "
                 "a sheet and never part of one. Nothing was saved: remove or move what is below that row, then load the file again.", s.title, s.past_row)
        if s.past_col:
            stop(f"“{s.title}” has data past column {get_column_letter(MAX_COLS)} (first in column {get_column_letter(s.past_col)}). The "
                 f"import reads at most {MAX_COLS} columns a sheet and never part of one. Nothing was saved: remove or move what is right "
                 "of that column, then load the file again.", s.title)
        if s.kind in found:
            stop(f"Two sheets look like the {s.kind.capitalize()} sheet: “{found[s.kind].title}” and “{s.title}”. Keep one.")
        found.setdefault(s.kind, s)
    if "schedule" in found and "students" not in found and found["schedule"].col("level") is not None:
        found["students"] = found["schedule"]          # one sheet with the details in front of the dates
    if "students" not in found:
        stop("No Students sheet was found: it needs a “Student Name” heading, with Level and Batch Type beside it.")
        return out

    def birth(sheet, row, no, who):
        c = sheet.col("date of birth", "dob", "birth date")
        value, readable = read_birth_date(row[c]) if c is not None else (None, True)
        if value and not "1900" < value < today.isoformat():
            value, readable = None, False
        if not readable:
            problems.append({"sheet": sheet.title, "row": no, "text": f"{who}: the date of birth cannot be read. Write it like 14-Mar-2014.", "stops": False})
        return value

    st = found["students"]
    c_name, c_id, c_level = st.col("student name", "student", "name of student"), st.col("student id", "stud id", "id"), st.col("level")
    c_type, c_count = st.col("batch type", "batch"), st.col("monthly classes", "classes a month", "monthly")
    for no, row in st.body():
        name = _text(row[c_name])
        if not name:
            if c_id is not None and _text(row[c_id]):
                stop(f"The student {_text(row[c_id])} has no name.", st.title, no)
            continue
        rec: Dict[str, Any] = {"row": no, "name": name, "id": _text(row[c_id]) if c_id is not None else "", "dob": birth(st, row, no, name)}
        raw_level, raw_type = (_text(row[c]) if c is not None else "" for c in (c_level, c_type))
        level = normalize_student_level(f"Level {raw_level}" if raw_level.isdigit() else raw_level, cfg)
        rec["level"] = None if level == UNKNOWN_LEVEL else level_id(level, cfg)
        rec["batch_type"] = batch_type_in(raw_type, cfg) or None
        for key, raw, what in (("level", raw_level, "level"), ("batch_type", raw_type, "batch type")):
            if raw and rec[key] is None:
                problems.append({"sheet": st.title, "row": no, "text": f"{name}: the {what} “{raw}” is not one of the academy's.", "stops": False})
        raw_count = _text(row[c_count]) if c_count is not None else ""
        rec["monthly_classes"] = int(raw_count) if raw_count.isdigit() and 1 <= int(raw_count) <= 31 else None
        if raw_count and rec["monthly_classes"] is None:
            problems.append({"sheet": st.title, "row": no, "text": f"{name}: monthly classes “{raw_count}” is not a number from 1 to 31.", "stops": False})
        rec.update(_free_times(st, row, no, name, problems))
        out["students"].append(rec)

    if "coaches" in found:
        co = found["coaches"]
        c_name, c_des, c_levels = co.col("coach name", "name of coach"), co.col("designation"), co.col("levels", "level")
        for no, row in co.body():
            name = _text(row[c_name])
            if not name:
                continue
            levels = []
            for part in filter(None, (p.strip() for p in re.split(r"[,;&/]| and ", _text(row[c_levels]) if c_levels is not None else ""))):
                lvl = normalize_student_level(f"Level {part}" if part.isdigit() else part, cfg)
                if lvl == UNKNOWN_LEVEL:
                    problems.append({"sheet": co.title, "row": no, "text": f"{name}: the level “{part}” is not one of the academy's.", "stops": False})
                else:
                    levels.append(level_id(lvl, cfg))
            out["coaches"].append({"row": no, "name": name, "dob": birth(co, row, no, name), "designation": _text(row[c_des]) if c_des is not None else "",
                                   "levels": sorted(set(levels)), **_free_times(co, row, no, name, problems)})

    if "schedule" in found:
        sc = found["schedule"]
        ym, why = _month_of(sc, today)
        if why:
            stop(why, sc.title)
            return out
        year, month = ym
        out["month"] = f"{year:04d}-{month:02d}"
        if (year, month) < (today.year, today.month):
            problems.append({"sheet": sc.title, "row": None, "text": f"{calendar.month_name[month]} {year} is over. Is this the right month?", "stops": False})
        last = calendar.monthrange(year, month)[1]
        c_name, c_id = sc.col("student name", "student", "name of student"), sc.col("student id", "stud id", "id")
        twice = [d for d in {d for d, _, _ in sc.dates.values()} if sum(1 for x, _, _ in sc.dates.values() if x == d) > 1]
        if twice:
            stop(f"The Schedule sheet has the {min(twice)}. of the month twice.", sc.title)
        for no, row in sc.body():
            name, sid = _text(row[c_name]), _text(row[c_id]) if c_id is not None else ""
            cells = []
            for c, (d, _, _) in sorted(sc.dates.items()):
                raw, coach = row[c], _text(row[c + 1]) if c + 1 < len(row) and c + 1 not in sc.dates else ""
                if not _text(raw) and not coach:
                    continue
                who, minutes = name or sid or f"Row {no}", _clock(raw)
                if d > last:
                    stop(f"{who}: {d} {calendar.month_name[month]} does not exist.", sc.title, no)
                elif minutes is None:
                    stop(f"{who}: the class time {f'“{_text(raw)}”' if _text(raw) else 'is missing'} on {d} {calendar.month_name[month]}{' cannot be read' if _text(raw) else ''}.", sc.title, no)
                elif not coach:
                    stop(f"{who}: the coach is missing on {d} {calendar.month_name[month]}.", sc.title, no)
                else:
                    cells.append({"date": f"{out['month']}-{d:02d}", "start": _hhmm(minutes), "coach": coach})
            if not name and not sid:
                if cells:
                    stop("A row with classes has no student name.", sc.title, no)
                continue
            out["schedule"].append({"row": no, "name": name, "id": sid, "classes": cells})
    return out
