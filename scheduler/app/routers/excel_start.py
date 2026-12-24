"""The one Excel that starts an academy (docs/PLAN_excel_start_2026-12-21.md): read it, put its schedule in, give a sample.

The web server is the only caller. It decides who is who (dates of birth live there), saves the people, and then sends the
classes here with real student IDs and coach names, so the schedule of the month is exactly the one in the file.
"""
import calendar
import copy
import re
import threading
from collections import defaultdict
from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, File, HTTPException, Query, Response, UploadFile
from pydantic import BaseModel, Field

from app import main as _m
from app.config import active_config, main_batch_type, normalize_batch_type
from app.engine import clock
from app.engine.baseline_service import baseline_classes
from app.engine.rule_engine import get_coach_reference, resolve_coach_canonical_name
from app.engine.time_utils import parse_time_to_minutes
from app.engine.tournaments import excel_sunday_rule, mark_excel_sunday
from app.ingestion.start_excel import read_start_excel
from app.outputs.start_excel_sample import sample_workbook
from app.security import read_excel_upload
from app.storage.database import (activate_baseline_db, get_active_baseline_db, list_baselines_for_month_db, list_locked_months_db,
                                  log_audit_event_db, save_baseline_db)

router = APIRouter()
_SAVING = threading.Lock()       # two answered cards at one time: each adds to the plan the other one left
_MONTH = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")
_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


@router.post("/api/excel-start/read")
async def read_api(file: UploadFile = File(...)):
    """What the file says; nothing is saved."""
    content = await read_excel_upload(file)
    _m.ensure_active_data()
    out = read_start_excel(content, clock.today(), active_config())
    month = out["month"]
    active = get_active_baseline_db(month) if month else None
    # which levels play when a Sunday class of the file is a tournament: running one never makes a coach a coach of those levels
    out["sunday_tournaments"] = excel_sunday_rule(month, active_config())
    out["month_now"] = {"locked": month in list_locked_months_db(), "classes": len((active or {}).get("classes_data") or [])} if month else None
    return out


@router.get("/api/excel-start/sample")
def sample_api(month: Optional[str] = Query(default=None)):
    """A filled sample for the academy's own levels and batch types, with made-up names."""
    today = clock.today()
    if month and not _MONTH.match(month):
        raise HTTPException(status_code=400, detail="Month must be YYYY-MM.")
    year, mon = map(int, month.split("-")) if month else (today.year + today.month // 12, today.month % 12 + 1)
    return Response(content=sample_workbook(year, mon, active_config()), media_type=_XLSX,
                    headers={"Content-Disposition": f'attachment; filename="Academy_Excel_Sample_{year:04d}-{mon:02d}.xlsx"'})


class SeatRow(BaseModel):
    date: str
    start: str
    coach: str = Field(..., min_length=1, max_length=60)
    student_id: str = Field(..., min_length=1, max_length=64)


class ScheduleRequest(BaseModel):
    month: str
    mode: Literal["new", "add"] = "new"        # new: this is the month's schedule; add: more seats into it (a question was answered)
    import_id: str = Field("", max_length=64)     # the upload these classes come from
    file_name: str = Field("", max_length=200)
    seats: List[SeatRow] = Field(default_factory=list, max_length=60000)
    user: str = "Admin"


def _report(baseline: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    return (baseline or {}).get("validation_report") or {}


def _slot(start: str) -> str:
    m = parse_time_to_minutes(start)
    if m is None:
        raise HTTPException(status_code=400, detail=f"The class time {start} cannot be read.")
    return f"{(m // 60 - 1) % 12 + 1:02d}:{m % 60:02d} {'AM' if m < 720 else 'PM'}"


@router.post("/api/excel-start/schedule")
def schedule_api(req: ScheduleRequest):
    with _SAVING:
        return save_schedule(req)


def save_schedule(req: ScheduleRequest):
    """
    The month's schedule becomes the file's, class by class; nothing is moved, merged or left out. A rule it breaks (a coach in two
    classes at one time) is kept and shown in the Action Center. `add` puts more seats into the month's plan; a seat already there
    is not put in twice, so the same request can be sent again.
    """
    if not _MONTH.match(req.month):
        raise HTTPException(status_code=400, detail="Month must be YYYY-MM.")
    locked = req.month in list_locked_months_db()
    before = get_active_baseline_db(req.month)
    if req.mode == "new" and not (before and req.import_id and _report(before).get("import_id") == req.import_id):
        before = None                                  # (the same upload again, its answer got lost: only what is missing is added)
    if before is None and req.mode == "new" and locked:
        raise HTTPException(status_code=409, detail="This month is published and locked. Unlock it on Month plans first.")
    _m.ensure_active_data()
    cfg = active_config()
    roster = {str(s.get("student_id")): s for s in _m.ACTIVE_DATA.get("students", [])}
    unknown = sorted({s.student_id for s in req.seats} - set(roster))
    coaches = {str(c.get("coach_name") or "").upper() for c in _m.ACTIVE_DATA.get("coaches", [])}
    names = {s.coach: resolve_coach_canonical_name(s.coach) for s in req.seats}
    missing = sorted(n for n in set(names.values()) if n.upper() not in coaches)
    if unknown or missing:
        raise HTTPException(status_code=409, detail=f"The engine does not know {', '.join((unknown + missing)[:10])} yet. Nothing was changed; press Save again.")
    if before is None and req.mode == "add":
        raise HTTPException(status_code=409, detail=f"{req.month} has no schedule any more, so the classes cannot be added.")
    if before is not None and _report(before).get("source") != "excel_start":
        raise HTTPException(status_code=409, detail=f"{req.month} was built again after the upload, so the classes of the file are not added to it. Upload the file again, or give these classes up.")

    last = calendar.monthrange(*map(int, req.month.split("-")))[1]
    classes_map: Dict[Any, Dict[str, Any]] = defaultdict(lambda: {"student_ids": [], "student_names": [], "levels": set(), "batch_types": set(), "day": "", "warnings": []})
    kept: List[Dict[str, Any]] = copy.deepcopy((before or {}).get("classes_data") or [])
    by_key = {(c["date"], parse_time_to_minutes(str(c.get("time_slot") or "")), resolve_coach_canonical_name(c.get("coach_name") or "")): c for c in kept}
    added = 0
    for seat in req.seats:
        if not seat.date.startswith(req.month + "-") or not seat.date[8:].isdigit() or not 1 <= int(seat.date[8:]) <= last:
            raise HTTPException(status_code=400, detail=f"{seat.date} is not a day of {req.month}.")
        s, coach, slot = roster[seat.student_id], names[seat.coach], _slot(seat.start)
        there = by_key.get((seat.date, parse_time_to_minutes(slot), coach))
        if there is not None:
            if seat.student_id not in there["student_ids"]:
                there["student_ids"].append(seat.student_id)
                there.setdefault("student_names", []).append(s.get("student_name"))
                if there.get("student_level") != s.get("student_level"):
                    there["student_level"] = "MIXED"
                mark_excel_sunday(there, roster, cfg)
                added += 1
            continue
        entry = classes_map[(seat.date, slot, coach)]
        if seat.student_id in entry["student_ids"]:
            continue
        entry["student_ids"].append(seat.student_id)
        entry["student_names"].append(s.get("student_name"))
        entry["levels"].add(s.get("student_level"))
        entry["batch_types"].add(normalize_batch_type(s.get("batch_type")) or main_batch_type(cfg))
        entry["day"] = calendar.day_name[calendar.weekday(*map(int, seat.date.split("-")))]
        added += 1

    if before is not None and not added:
        return {"status": "success", "month": req.month, "added": 0, "class_count": len(kept), "locked": locked}
    placed = defaultdict(int)
    for seat in {(x.date, _slot(x.start), x.student_id) for x in req.seats}:
        placed[seat[2]] += 1
    people = {s["student_id"]: s for s in (before or {}).get("students_data") or []}
    for sid in placed:
        people.setdefault(sid, dict(copy.deepcopy(roster[sid]), classes_scheduled_count=placed[sid]))
    # a rule the file breaks is kept: the Action Center checks the month's classes itself, and its card goes away once it is fixed
    new, _, broken = baseline_classes(classes_map, list(people.values()), get_coach_reference(cfg), cfg)
    classes = kept + new
    versions = [b.get("version") or 0 for b in list_baselines_for_month_db(req.month)]
    now = clock.real_now()
    record = {
        "month": req.month, "version": max(versions, default=0) + 1, "status": "Draft", "file_name": req.file_name or f"Excel_{req.month}.xlsx",
        "uploaded_by": req.user, "uploaded_at": now.strftime("%Y-%m-%d %I:%M %p"), "student_count": len(people), "class_count": len(classes),
        "student_class_count": sum(len(c["student_ids"]) for c in classes), "students_data": list(people.values()), "classes_data": classes,
        "baseline_exceptions": [], "created_at": now.strftime("%Y-%m-%d %H:%M:%S"),
        "validation_report": {"blocking": [], "baseline_exceptions": [], "info": [], "coach_roster": _m.active_coach_roster(), "source": "excel_start",
                              "import_id": req.import_id or _report(before).get("import_id") or ""},
    }
    save_baseline_db(record)
    # a new schedule: changes made on the one it replaces would move its classes, so they are set aside with it
    if not activate_baseline_db(req.month, record["version"], req.user, set_aside_changes=before is None):
        raise HTTPException(status_code=500, detail="The schedule was saved but could not be made active.")
    log_audit_event_db(user=req.user, action="EXCEL_START_SCHEDULE", entity_type="BASELINE", entity_id=f"{req.month}_v{record['version']}", before=None,
                       after={"mode": req.mode, "version": record["version"], "file_name": record["file_name"], "classes": len(classes), "seats_added": added},
                       violated_rules=[], source_page="Excel upload", month=req.month)
    _m.ScheduleEventBus.emit_change(req.month)
    return {"status": "success", "month": req.month, "version": record["version"], "added": added, "class_count": len(classes), "rules_broken": len(broken), "locked": locked}
