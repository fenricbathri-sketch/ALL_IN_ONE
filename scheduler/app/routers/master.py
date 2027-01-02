"""Students, coaches, batches, Excel upload / template, deleted records (all /api/master/* routes).

Moved out of app/main.py unchanged (UPGRADE_PLAN Part 0, step 0b): same paths, bodies and responses.
Shared helpers and models still live in app.main; ACTIVE_DATA and CURRENT_CONFIG are read through `_m`
because main replaces those objects.
"""
from app.engine import clock
from app.engine.clock import current_month
from fastapi import APIRouter
from app import main as _m
from app.config import (active_config, batch_type_config, batch_type_rank, canonical_coach_name, is_reference_academy,
                        main_batch_type, official_levels)
from app.engine.reason_text import join_words
from app.models.student import student_rating
from app.storage.database import batch_id_exists_db

# Every helper, model and import of app.main, as these handlers used them when they lived there
globals().update({k: v for k, v in vars(_m).items() if not k.startswith("__") and k not in ("ACTIVE_DATA", "CURRENT_CONFIG")})

router = APIRouter()

@router.post("/api/upload")
async def upload_excel_data(file: UploadFile = File(...)):
    content = await read_excel_upload(file)
    students, coaches, errors = parse_excel_file(content, _m.CURRENT_CONFIG)

    if not students or not coaches:
        err_msg = f"Excel parsing returned {len(students)} students and {len(coaches)} coaches. Please make sure the file contains 'Students' and 'Coaches' sheets matching the required fields."
        if errors:
            err_msg += f" (First error: {errors[0].get('message')})"
        raise HTTPException(status_code=400, detail=err_msg)

    now_str = clock.real_now().strftime("%Y-%m-%d %I:%M %p")
    stored = load_master_data_db(include_inactive=True)
    stored_students = {s.get("student_id"): s for s in stored.get("students", [])}
    stored_coaches = {resolve_coach_canonical_name(c.get("coach_name", "")).upper(): c for c in stored.get("coaches", [])}

    s_dicts, added, updated = [], [], []
    for st in students:
        row = st.model_dump(include=UPLOAD_STUDENT_FIELDS)
        old = stored_students.get(row["student_id"])
        if old:
            merged = dict(old)
            merged.update(row)
            # A level / batch type the sheet could not read never replaces a known one
            if row.get("level_unresolved") and not old.get("level_unresolved") and old.get("student_level"):
                merged["student_level"], merged["level_unresolved"] = old["student_level"], False
            if row.get("batch_type_unresolved") and not old.get("batch_type_unresolved") and old.get("batch_type"):
                merged["batch_type"], merged["batch"], merged["batch_type_unresolved"] = old["batch_type"], old.get("batch"), False
            updated.append(row["student_id"])
        else:
            merged = st.model_dump()
            added.append(row["student_id"])
        s_dicts.append(merged)

    c_dicts = []
    for co in coaches:
        row = co.model_dump()
        old = stored_coaches.get(resolve_coach_canonical_name(row.get("coach_name", "")).upper())
        merged = dict(old or {})
        merged.update({k: v for k, v in row.items() if k not in UPLOAD_KEEP_COACH_FIELDS or not old})
        if old:
            merged["coach_name"] = old["coach_name"]
        c_dicts.append(merged)

    # One transaction: students and coaches in the file are added or updated; nobody is removed
    upsert_master_records_db(s_dicts, c_dicts, errors, filename=file.filename, upload_timestamp=now_str)
    log_db_status("AFTER_EXCEL_UPLOAD")
    refreshed = load_master_data_db()
    _m.ACTIVE_DATA["students"] = refreshed.get("students", [])
    _m.ACTIVE_DATA["coaches"] = refreshed.get("coaches", [])
    _m.ACTIVE_DATA["parsing_errors"] = errors
    _m.ACTIVE_DATA["filename"] = file.filename
    _m.ACTIVE_DATA["upload_timestamp"] = now_str
    ScheduleEventBus.emit_change(clock.today().strftime("%Y-%m"))

    return {
        "filename": file.filename,
        "upload_timestamp": now_str,
        "total_students_parsed": len(students),
        "total_coaches_parsed": len(coaches),
        "students_added": len(added),
        "students_updated": len(updated),
        "students_unchanged": len(stored_students) - len(updated),
        "parsing_errors_count": len(errors),
        "parsing_errors": errors
    }


@router.get("/api/data/summary")
def get_data_summary():
    ensure_active_data()
    return {
        "students_count": len(_m.ACTIVE_DATA["students"]),
        "coaches_count": len(_m.ACTIVE_DATA["coaches"]),
        "parsing_errors": _m.ACTIVE_DATA["parsing_errors"],
        "filename": _m.ACTIVE_DATA.get("filename", "Students and coaches"),
        "upload_timestamp": _m.ACTIVE_DATA.get("upload_timestamp", "")
    }


@router.get("/api/master/data")
def get_master_data():
    ensure_active_data()
    return {
        "students": _m.ACTIVE_DATA["students"],
        "coaches": coaches_with_qualified_levels(_m.ACTIVE_DATA["coaches"]),
        "batches": _m.ACTIVE_DATA.get("batches", []),
        "filename": _m.ACTIVE_DATA.get("filename", "Students and coaches"),
        "upload_timestamp": _m.ACTIVE_DATA.get("upload_timestamp", "")
    }


@router.get("/api/master/batches")
def get_master_batches():
    ensure_active_data()
    return {
        "batches": _m.ACTIVE_DATA.get("batches", []),
        "count": len(_m.ACTIVE_DATA.get("batches", []))
    }


@router.get("/api/master/stats")
def get_master_statistics():
    ensure_active_data()
    from app.storage.database import get_master_statistics_db
    return get_master_statistics_db()


@router.get("/api/master/students")
def get_master_students():
    ensure_active_data()
    return {
        "students": _m.ACTIVE_DATA.get("students", []),
        "count": len(_m.ACTIVE_DATA.get("students", []))
    }


@router.get("/api/master/coaches")
def get_master_coaches():
    ensure_active_data()
    return {
        "coaches": coaches_with_qualified_levels(_m.ACTIVE_DATA.get("coaches", [])),
        "count": len(_m.ACTIVE_DATA.get("coaches", []))
    }


# Two people, one batch (2027-01-02). An edit names the fields its form changed, and what each of them was when the form opened
# (`seen`). They are compared with the stored batch here, under the one write lock (main.serialize_writes): the same field changed by
# somebody else = nothing is saved, 409 "stale" with the values of now. Everything else stays as it is stored.
BATCH_FORM_FIELDS = ("batch_name", "batch_type", "level", "capacity_min", "capacity_max", "fixed_trainer", "weekly_slots", "student_ids", "notes")
# Answered together: a size means something only for its type, and a fixed trainer must teach the level
BATCH_FIELD_GROUPS = ({"batch_type", "capacity_min", "capacity_max"}, {"level", "fixed_trainer"})
# What the checks of a batch look at: one of these, changed by somebody else, can be why this form's change is refused
BATCH_CHECKED_FIELDS = ("batch_type", "capacity_min", "capacity_max", "level", "fixed_trainer", "student_ids")


def _own_sizes(b_type: str):
    """(minimum, maximum) of the batch type itself: what an empty size means."""
    type_max = batch_max_capacity(b_type, _m.CURRENT_CONFIG)
    type_min = max(1, int(getattr(batch_type_config(b_type, _m.CURRENT_CONFIG), "min_capacity", 1) or 1))
    return (min(type_min, type_max) if type_max else type_min), type_max


def _comparable_batch(b: Dict[str, Any]) -> Dict[str, Any]:
    """The form's fields as they are compared: spaces, other spellings, the order of the students and an empty size are no difference."""
    b_type = normalize_batch_type(b.get("batch_type")) or str(b.get("batch_type") or "")
    own_min, own_max = _own_sizes(b_type)
    return {
        "batch_name": " ".join(str(b.get("batch_name") or "").split()),
        "batch_type": b_type,
        "level": str(b.get("level") or ""),
        "capacity_min": own_min if b.get("capacity_min") is None else b["capacity_min"],
        "capacity_max": own_max if b.get("capacity_max") is None else b["capacity_max"],
        "fixed_trainer": canonical_coach_name(str(b.get("fixed_trainer") or "").strip() or "Unassigned"),
        "weekly_slots": [str(x) for x in b.get("weekly_slots") or []],
        "student_ids": {str(x) for x in b.get("student_ids") or []},
        "notes": str(b.get("notes") or ""),
    }


def _ask_about(stored: Dict[str, Any], fields) -> HTTPException:
    """409 with the stored values of these fields, and of those that are answered together with them: the form asks which one counts."""
    asked = set(fields)
    for group in BATCH_FIELD_GROUPS:
        if asked & group:
            asked |= group
    return HTTPException(status_code=409, detail={
        "message": "Someone else changed this batch while the form was open. Nothing was saved yet.",
        "code": "stale", "current": {k: stored.get(k) for k in BATCH_FORM_FIELDS if k in asked}})


def _edited_batch(stored: Optional[Dict[str, Any]], sent: Dict[str, Any], seen: Dict[str, Any]) -> Dict[str, Any]:
    """The stored batch with the fields this form changed; 409 when it is gone, or when one of them is not what the form saw."""
    if stored is None:
        raise HTTPException(status_code=409, detail="This batch was archived meanwhile. Nothing was saved.")
    changed = [k for k in BATCH_FORM_FIELDS if k in seen]
    mine = {**stored, **{k: sent[k] for k in changed}}
    if "batch_name" in changed:
        mine["batch_name"] = _saved_batch_name(mine)     # a Save that is repeated is compared with the name it was saved under
    before, now, after = (_comparable_batch(x) for x in ({**stored, **{k: seen[k] for k in changed}}, stored, mine))
    stale = [k for k in changed if now[k] != before[k] and now[k] != after[k]]
    if stale:
        raise _ask_about(stored, stale)
    return {**mine, "students": [], "remove_from_other_batches": sent.get("remove_from_other_batches")}


def _saved_batch_name(b_dict: Dict[str, Any]) -> str:
    """The name a batch is saved under."""
    from app.constants.batch_naming import normalize_batch_name_to_subdivision, parse_batch_subdivision_name
    if not is_reference_academy():
        # The academy names its own batches: the name is kept as typed
        name = " ".join(str(b_dict["batch_name"] or "").split())
        if not name:
            raise HTTPException(status_code=400, detail="Give the batch a name.")
        return name
    if not parse_batch_subdivision_name(b_dict["batch_name"]):
        # A free-text name becomes the standard subdivision name; its number is the first one no other batch uses
        taken = {str(b.get("batch_name") or "").strip().upper() for b in _m.ACTIVE_DATA.get("batches", [])
                 if b.get("batch_id") != b_dict.get("batch_id")}
        for n in range(1, 100):
            candidate = normalize_batch_name_to_subdivision(
                b_dict["batch_name"],
                default_btype=b_dict.get("batch_type", main_batch_type()),
                default_level=b_dict.get("level", fallback_level("Beginner 1")),
                subdivision_num=n
            )
            if candidate.upper() not in taken:
                break
        return candidate
    return b_dict["batch_name"]


@router.post("/api/master/batches")
def save_master_batch(req: MasterBatchRequest):
    ensure_active_data()
    sent = req.model_dump()
    seen, is_new = sent.pop("seen", None), sent.pop("is_new", None)
    if seen is not None:
        seen = {k: v for k, v in seen.items() if k in req.model_fields_set}     # a field that was not sent was not changed
    stored = next((b for b in _m.ACTIVE_DATA.get("batches", []) if b.get("batch_id") == req.batch_id), None)
    if is_new:
        # A new batch never takes the place of another one; the same Save once more (its answer was lost) is no other batch
        if stored is not None and _comparable_batch({**sent, "batch_name": _saved_batch_name(sent)}) != _comparable_batch(stored):
            raise HTTPException(status_code=409, detail=f"Batch ID {req.batch_id} is already used by {stored.get('batch_name')}. Choose another ID, or leave it empty.")
        if stored is None and batch_id_exists_db(req.batch_id):
            raise HTTPException(status_code=409, detail=f"Batch ID {req.batch_id} belongs to an archived batch. Choose another ID, or leave it empty.")
    b_dict = sent if seen is None else _edited_batch(stored, sent, seen)
    previous = stored or {}
    b_dict["batch_name"] = _saved_batch_name(b_dict)

    # Hard limits from config: one of the academy's batch types, its capacity, only students of that type
    b_type = normalize_batch_type(b_dict.get("batch_type"))
    if not b_type:
        codes = join_words(sorted(active_config().batch_types, key=batch_type_rank), "or")
        raise HTTPException(status_code=400, detail=f"Batch type must be {codes} (got '{b_dict.get('batch_type')}').")
    clash = next((b for b in _m.ACTIVE_DATA.get("batches", []) if b.get("batch_id") != b_dict.get("batch_id")
                  and str(b.get("batch_name") or "").strip().upper() == str(b_dict.get("batch_name") or "").strip().upper()), None)
    if clash:
        raise HTTPException(status_code=400, detail=f"Batch name {b_dict.get('batch_name')} is already used by {clash.get('batch_id')}. Choose another name.")
    b_dict["batch_type"] = b_type
    try:
        _check_batch(b_dict, previous, b_type)
    except HTTPException:
        # Refused, and perhaps only because of something somebody else changed, which this form does not show yet: ask about that first
        if seen is not None:
            shown, now = _comparable_batch(sent), _comparable_batch(previous)
            others = [k for k in BATCH_CHECKED_FIELDS if k in req.model_fields_set and k not in seen and shown[k] != now[k]]
            if others:
                raise _ask_about(previous, others)
        raise

    # Hydrate student details if student_ids provided
    if b_dict.get("student_ids"):
        id_set = set(b_dict["student_ids"])
        b_dict["students"] = [
            {
                "student_id": s["student_id"],
                "student_name": s["student_name"],
                "student_level": s.get("student_level", b_dict["level"]),
                "rating": student_rating(s, "-"),
                "fixed_trainer": b_dict["fixed_trainer"]
            }
            for s in _m.ACTIVE_DATA["students"] if s["student_id"] in id_set
        ]
    b_dict["student_count"] = len(b_dict.get("students", []))
    
    _m.ACTIVE_DATA["batches"] = [b for b in _m.ACTIVE_DATA.get("batches", []) if b["batch_id"] != req.batch_id]
    _m.ACTIVE_DATA["batches"].append(b_dict)
    save_single_batch_db(b_dict)
    ids = b_dict["student_ids"]
    newly_added = [x for x in ids if x not in (previous.get("student_ids") or [])]
    remove_others = bool(b_dict.pop("remove_from_other_batches", False))
    move_students_into_batch(b_dict, newly_added, remove_from_others=remove_others)
    _follow_roster(b_dict, previous.get("student_ids") or [], ids, previous.get("batch_name"))
    sync_active_schedule_master_data()
    ScheduleEventBus.emit_change(current_month())
    return {"status": "success", "batch": b_dict}


def _check_batch(b_dict: Dict[str, Any], previous: Dict[str, Any], b_type: str) -> None:
    """400 when the batch breaks a limit: its sizes, a level or fixed trainer chosen now, a student who cannot join. Fills an empty size."""
    own_min, type_max = _own_sizes(b_type)
    # CUST-04: an omitted size is the type's own (a custom 2-3 or 6-12 type no longer gets 1 and 8); a given one is checked,
    # never replaced (0 is not "left out"). A batch with fewer students than its minimum is allowed (the page warns).
    if b_dict.get("capacity_min") is None:
        b_dict["capacity_min"] = own_min
    if b_dict.get("capacity_max") is None:
        b_dict["capacity_max"] = type_max
    if b_dict["capacity_min"] < 1:
        raise HTTPException(status_code=400, detail="Minimum must be at least 1 student.")
    if b_dict["capacity_max"] < 1:
        raise HTTPException(status_code=400, detail="Maximum must be at least 1 student.")
    if b_dict["capacity_max"] > type_max:
        raise HTTPException(status_code=400, detail=f"A {b_type} batch holds at most {type_max} student(s); capacity {b_dict['capacity_max']} is not allowed.")
    if b_dict["capacity_min"] > b_dict["capacity_max"]:
        raise HTTPException(status_code=400, detail=f"Minimum {b_dict['capacity_min']} is more than the maximum {b_dict['capacity_max']}.")
    ids = list(dict.fromkeys(b_dict.get("student_ids") or []))
    b_dict["student_ids"] = ids
    if len(ids) > b_dict["capacity_max"]:
        raise HTTPException(status_code=400, detail=f"{len(ids)} students do not fit: this batch holds at most {b_dict['capacity_max']}.")
    # CUST-05: a level or fixed trainer chosen now must be valid now; an edit that keeps both keeps them (history)
    trainer = str(b_dict.get("fixed_trainer") or "").strip() or "Unassigned"
    b_dict["fixed_trainer"] = trainer
    level_changed = not previous or str(previous.get("level") or "") != str(b_dict.get("level") or "")
    trainer_changed = not previous or canonical_coach_name(previous.get("fixed_trainer") or "Unassigned") != canonical_coach_name(trainer)
    if level_changed and b_dict.get("level") not in official_levels(_m.CURRENT_CONFIG):
        raise HTTPException(status_code=400, detail=f"{b_dict.get('level')} is not one of the academy's levels now. Choose a level from the list.")
    if trainer.upper() != "UNASSIGNED" and (level_changed or trainer_changed):
        coach = next((c for c in _m.ACTIVE_DATA.get("coaches", []) if canonical_coach_name(c.get("coach_name")) == canonical_coach_name(trainer)), None)
        if coach is None:
            raise HTTPException(status_code=400, detail=f"{trainer} is not a coach here. Choose a fixed trainer from the list, or Not fixed.")
        if coach.get("is_active") is False:
            raise HTTPException(status_code=400, detail=f"{trainer} is not an active coach. Choose another fixed trainer, or Not fixed.")
        from app.models.coach import CoachModel
        if not CoachModel(**coach).can_handle_level(b_dict["level"], _m.CURRENT_CONFIG):
            raise HTTPException(status_code=400, detail=f"{trainer} does not teach {b_dict['level']}. Choose a fixed trainer for this level, or Not fixed.")
    students_by_id = {s["student_id"]: s for s in _m.ACTIVE_DATA["students"]}
    # CUST-02: an old mismatch is reported, not blocked, only while the batch keeps its type; a type change checks everybody who stays
    same_type = bool(previous) and normalize_batch_type(previous.get("batch_type")) == b_type
    for sid in ids:
        if same_type and sid in (previous.get("student_ids") or []):
            continue  # already in the batch; an old mismatch is reported, not blocked
        s = students_by_id.get(sid)
        if s is None:
            raise HTTPException(status_code=400, detail=f"Unknown student '{sid}'.")
        if normalize_batch_type(s.get("batch_type")) != b_type:
            raise HTTPException(status_code=400, detail=f"{s.get('student_name')} ({sid}) is a {s.get('batch_type')} student and cannot join a {b_type} batch.")


def _follow_roster(batch: Dict[str, Any], before: List[str], after: List[str], old_name: Optional[str] = None) -> None:
    """
    CUST-03: the student records follow the saved roster. A student who left the batch no longer points at it, and a student who
    stays carries the batch's (new) name. Only records that point at THIS batch change: a student who is in another batch is untouched.
    """
    from app.storage.database import save_single_student_db
    bid, gone, stay = batch.get("batch_id"), set(before) - set(after), set(after)
    for st in _m.ACTIVE_DATA.get("students", []):
        sid = st.get("student_id")
        if st.get("assigned_batch_id") != bid:
            continue
        if sid in gone:
            st["assigned_batch_id"] = None
            if st.get("batch") in {old_name, batch.get("batch_name")}:     # the batch's name, not an old "type + level" label
                st["batch"] = None
            save_single_student_db(st)
        elif sid in stay and st.get("batch") != batch.get("batch_name"):
            st["batch"] = batch.get("batch_name")
            save_single_student_db(st)


@router.delete("/api/master/batches/{batch_id:path}")
def delete_master_batch(batch_id: str, scope: str = Query(default="remove_from_schedule")):
    ensure_active_data()
    existing_batch = next((b for b in _m.ACTIVE_DATA.get("batches", []) if b.get("batch_id") == batch_id), None)
    bname = existing_batch.get("batch_name", batch_id) if existing_batch else batch_id
    blevel = existing_batch.get("level", fallback_level("Basic 1")) if existing_batch else fallback_level("Basic 1")
    btype = existing_batch.get("batch_type", main_batch_type()) if existing_batch else main_batch_type()
    coach = existing_batch.get("fixed_trainer", "") if existing_batch else ""

    # Calculate affected upcoming classes vs preserved historical classes
    hist_count = 0
    upc_count = 0
    affected_students = set()
    try:
        eff = get_effective_schedule(current_month())
        all_cls = eff.get("scheduled_classes", [])
        now = clock.now()
        today_str = now.strftime("%Y-%m-%d")
        now_min = now.hour * 60 + now.minute
        for cls in all_cls:
            if cls.get("batch_name") == bname or cls.get("batch_id") == batch_id:
                c_dt = cls.get("date", "")
                c_tm = parse_time_to_minutes(cls.get("time_slot", "")) or 0
                if c_dt > today_str or (c_dt == today_str and c_tm > now_min):
                    upc_count += 1
                    for sid in cls.get("student_ids", []):
                        affected_students.add(sid)
                else:
                    hist_count += 1
    except Exception:
        pass

    scope_clean = scope if scope in ["remove_from_schedule", "archive", "permanent"] else "remove_from_schedule"

    if scope_clean == "permanent":
        _m.ACTIVE_DATA["batches"] = [b for b in _m.ACTIVE_DATA.get("batches", []) if b["batch_id"] != batch_id]
        delete_single_batch_db(batch_id)
    else:
        for b in _m.ACTIVE_DATA.get("batches", []):
            if b["batch_id"] == batch_id:
                b["status"] = "ARCHIVED" if scope_clean == "archive" else "REMOVED_FROM_SCHEDULE"
                save_single_batch_db(b)
        _m.ACTIVE_DATA["batches"] = [b for b in _m.ACTIVE_DATA.get("batches", []) if b["batch_id"] != batch_id]

    # Audit log in deleted_records table (Section 2 & 3)
    rec_id = f"DEL_BATCH_{batch_id.replace('-', '_').upper()}_{uuid.uuid4().hex[:6]}"
    from app.storage.database import save_deleted_record_db
    save_deleted_record_db({
        "record_id": rec_id,
        "record_type": "batch",
        "record_name": f"{bname} ({batch_id})",
        "deletion_scope": scope_clean,
        "deleted_by": "Admin",
        "affected_future_classes": upc_count,
        "historical_classes_preserved": hist_count,
        "notes": f"Batch {bname} ({batch_id}) deleted with scope '{scope_clean}'. Trainer: {coach}, Level: {blevel}, Type: {btype}. {hist_count} past classes preserved, {upc_count} future classes routed to Attention Required ({len(affected_students)} students affected).",
        "data": existing_batch or {"batch_id": batch_id, "batch_name": bname, "level": blevel, "batch_type": btype}
    })

    sync_active_schedule_master_data()
    ScheduleEventBus.emit_change(current_month())
    return {
        "status": "success",
        "deleted_batch_id": batch_id,
        "batch_name": bname,
        "scope": scope_clean,
        "deletion_scope": scope_clean,
        "affected_future_classes": upc_count,
        "historical_classes_preserved": hist_count,
        "affected_students_count": len(affected_students),
        "record_id": rec_id
    }


@router.post("/api/master/students")
def save_master_student(req: MasterStudentRequest):
    ensure_active_data()
    s_dict = req.model_dump()
    s_dict.pop("remove_from_other_batches", None)
    for key in ("requirement_mode", "start_date"):  # not sent: keep the stored value (or the model default)
        if s_dict.get(key) is None:
            s_dict.pop(key, None)
    existing_students = _m.ACTIVE_DATA.get("students", [])
    is_new = not any(s.get("student_id") == req.student_id for s in existing_students)
    if is_new:
        from app.engine.student_status import is_left
        departed = next((x for x in load_master_data_db(include_inactive=True).get("students", [])
                         if x.get("student_id") == req.student_id and is_left(x)), None)
        if departed:
            raise HTTPException(status_code=400, detail=f"{req.student_id} belongs to {departed.get('student_name')}, who left the academy. "
                                                        "Use Reactivate in the Left Students list instead of creating the record again.")

    # F1 Validation
    is_valid, errors = validate_student_data(s_dict, existing_students, is_new=is_new)
    if not is_valid:
        raise HTTPException(status_code=400, detail={"errors": errors, "message": "; ".join(errors)})

    # The chosen batch must have room and the same batch type; the student's batch name follows the batch
    target_batch = None
    if req.assigned_batch_id:
        target_batch = next((b for b in _m.ACTIVE_DATA.get("batches", []) if b.get("batch_id") == req.assigned_batch_id), None)
        if target_batch is None:
            raise HTTPException(status_code=400, detail=f"Batch {req.assigned_batch_id} does not exist.")
        if req.student_id not in (target_batch.get("student_ids") or []):
            batch_room_check(target_batch, s_dict)
        s_dict["batch"] = target_batch.get("batch_name")

    # Derive tournament eligibility (read-only)
    model_inst = StudentModel(**s_dict)
    s_dict["tournament_eligibility"] = model_inst.get_tournament_eligibility()
    if not s_dict.get("batch"):
        from app.constants.batch_naming import format_batch_subdivision_name
        s_dict["batch"] = format_batch_subdivision_name(
            s_dict.get("batch_type", main_batch_type()),
            s_dict.get("student_level", fallback_level("Beginner 1")),
            1
        ) if is_reference_academy() else s_dict.get("batch_type", main_batch_type())

    # If editing, check for scheduling-relevant conversions
    if not is_new:
        prev_s = next((s for s in existing_students if s.get("student_id") == req.student_id), None)
        if prev_s:
            if prev_s.get("student_level") != req.student_level:
                history = list(s_dict.get("level_history", []))
                history.append({
                    "from_level": prev_s.get("student_level"),
                    "to_level": req.student_level,
                    "changed_at": clock.real_now().strftime("%Y-%m-%d %I:%M %p"),
                    "reason": "Administrative level update"
                })
                s_dict["level_history"] = history
            if prev_s.get("batch_type") != req.batch_type:
                eff = get_effective_schedule(current_month())
                s_map = {s["student_id"]: s for s in existing_students}
                s_map[req.student_id] = s_dict
                handle_batch_type_conversion(
                    student_id=req.student_id,
                    new_batch_type=req.batch_type,
                    all_classes=eff.get("scheduled_classes", []),
                    student_master_map=s_map,
                    month=current_month()
                )

    # The edit form does not send the uploaded-schedule fields, so keep them from the stored record (spec §1).
    # A level or batch type the admin has actually changed resolves the matching "unresolved" flag.
    prev_record = next((s for s in existing_students if s.get("student_id") == req.student_id), None)
    if prev_record:
        for key in ("recurring_slots", "planned_classes", "actual_classes", "level_unresolved", "batch_type_unresolved",
                    "breaks", "status_history", "status", "review_note", "requirement_mode", "start_date", "batch_name"):
            if key in prev_record and key not in s_dict:
                s_dict[key] = prev_record[key]
        from app.config import official_levels
        if s_dict.get("student_level") in official_levels() and s_dict.get("student_level") != prev_record.get("student_level"):
            s_dict["level_unresolved"] = False
        if normalize_batch_type(s_dict.get("batch_type")) and s_dict.get("batch_type") != prev_record.get("batch_type"):
            s_dict["batch_type_unresolved"] = False
    elif is_new and not s_dict.get("start_date"):
        # Added mid-month: this month's count is pro-rated from today
        s_dict["start_date"] = clock.today().isoformat()

    _m.ACTIVE_DATA["students"] = [s for s in existing_students if s["student_id"] != req.student_id]
    _m.ACTIVE_DATA["students"].append(s_dict)
    from app.storage.database import save_single_student_db
    save_single_student_db(s_dict)

    if target_batch is not None:
        s_ids = target_batch.get("student_ids", []) or []
        if req.student_id not in s_ids:
            target_batch["student_ids"] = s_ids + [req.student_id]
            target_batch["student_count"] = len(target_batch["student_ids"])
            save_single_batch_db(target_batch)
        move_students_into_batch(target_batch, [req.student_id], remove_from_others=bool(req.remove_from_other_batches))

    sync_active_schedule_master_data()
    ScheduleEventBus.emit_change(current_month(), student_ids=[req.student_id])
    return {"status": "success", "student": s_dict}


@router.delete("/api/master/students/{student_id}")
def delete_master_student(student_id: str, scope: str = Query(default="remove_from_schedule")):
    ensure_active_data()
    import copy
    existing_student = next((s for s in _m.ACTIVE_DATA["students"] if s.get("student_id") == student_id), None)
    # Snapshot before any change, so restore brings back exactly this record (without the archive status)
    snapshot = copy.deepcopy(existing_student) if existing_student else None
    sname = existing_student.get("student_name", student_id) if existing_student else student_id
    sbatch = (existing_student.get("assigned_batch_id") if existing_student else None) or "Unassigned"
    slevel = existing_student.get("student_level", fallback_level("Basic 1")) if existing_student else fallback_level("Basic 1")
    sbtype = existing_student.get("batch_type", main_batch_type()) if existing_student else main_batch_type()

    now = clock.now()
    today_str = now.strftime("%Y-%m-%d")
    now_min = now.hour * 60 + now.minute

    def is_upcoming(cls: Dict[str, Any]) -> bool:
        c_dt = cls.get("date", "")
        c_tm = parse_time_to_minutes(cls.get("time_slot", "")) or 0
        return c_dt > today_str or (c_dt == today_str and c_tm > now_min)

    # Calculate affected upcoming classes vs preserved historical classes
    hist_count = 0
    upc_count = 0
    try:
        eff = get_effective_schedule(default_month())
        all_cls = eff.get("scheduled_classes", [])
        for cls in all_cls:
            if student_id in cls.get("student_ids", []):
                if is_upcoming(cls):
                    upc_count += 1
                else:
                    hist_count += 1
    except Exception:
        pass

    scope_clean = scope if scope in ["remove_from_schedule", "archive", "permanent"] else "remove_from_schedule"

    if scope_clean == "permanent":
        from app.storage.database import delete_single_student_db
        delete_single_student_db(student_id)
    elif existing_student:
        # Mark student as archived / removed: the row stays (for restore) but master reads skip it
        archived = copy.deepcopy(existing_student)
        archived["status"] = "ARCHIVED" if scope_clean == "archive" else "REMOVED_FROM_SCHEDULE"
        from app.storage.database import save_single_student_db
        save_single_student_db(archived)
    _m.ACTIVE_DATA["students"] = [s for s in _m.ACTIVE_DATA["students"] if s["student_id"] != student_id]

    # Cascade unlink from in-memory batches
    for b in _m.ACTIVE_DATA.get("batches", []):
        s_ids = b.get("student_ids", [])
        if student_id in s_ids:
            b["student_ids"] = [sid for sid in s_ids if sid != student_id]
            b["students"] = [s for s in b.get("students", []) if s.get("student_id") != student_id]
            b["student_count"] = len(b["students"])
            save_single_batch_db(b)

    # Remove student from upcoming classes of the latest Draft run. Completed classes are always kept
    # (they are what historical_classes_preserved counts). A Finalized schedule is protected: it is left
    # as-is and the Attention page reports the archived student's upcoming classes instead.
    latest_sched = get_latest_schedule_db()
    if latest_sched and latest_sched.get("status") != "Finalized":
        modified_sched = False
        for cls in latest_sched.get("scheduled_classes", []):
            if student_id in cls.get("student_ids", []) and is_upcoming(cls):
                ids = cls.get("student_ids", [])
                names = cls.get("student_names", [])
                # Pair names with ids BEFORE filtering so the remaining names stay aligned
                kept = [(sid, names[i] if i < len(names) else sid) for i, sid in enumerate(ids) if sid != student_id]
                cls["student_ids"] = [sid for sid, _ in kept]
                cls["student_names"] = [name for _, name in kept]
                modified_sched = True
        if modified_sched:
            save_schedule_db(latest_sched)

    # Audit log in deleted_records table (Section 2 & 3)
    rec_id = f"DEL_STU_{student_id.upper()}_{uuid.uuid4().hex[:6]}"
    from app.storage.database import save_deleted_record_db
    save_deleted_record_db({
        "record_id": rec_id,
        "record_type": "student",
        "record_name": f"{sname} ({student_id})",
        "deletion_scope": scope_clean,
        "deleted_by": "Admin",
        "affected_future_classes": upc_count,
        "historical_classes_preserved": hist_count,
        "notes": f"Student {sname} ({student_id}) processed with scope '{scope_clean}'. Level: {slevel}, Batch: {sbatch}. {hist_count} past classes preserved, {upc_count} future classes unlinked.",
        "data": snapshot or {"student_id": student_id, "student_name": sname, "student_level": slevel, "batch_type": sbtype}
    })

    sync_active_schedule_master_data()
    ScheduleEventBus.emit_change(current_month(), student_ids=[student_id])
    return {
        "status": "success",
        "deleted_student_id": student_id,
        "student_name": sname,
        "scope": scope_clean,
        "deletion_scope": scope_clean,
        "affected_future_classes": upc_count,
        "historical_classes_preserved": hist_count,
        "record_id": rec_id
    }


@router.post("/api/master/students/{student_id}/break")
def apply_student_break(student_id: str, req: StudentBreakRequest):
    from app.engine.student_status import validate_new_break, is_left
    s = _stored_student_or_404(student_id)
    if is_left(s):
        raise HTTPException(status_code=400, detail=f"{s.get('student_name')} has left the academy; reactivate them first.")
    start, end = _parse_day(req.start_date, "Start date"), _parse_day(req.end_date, "End date")
    problem = validate_new_break(s, start, end)
    if problem:
        raise HTTPException(status_code=400, detail=f"Break not applied. {problem}")
    before = {"breaks": copy.deepcopy(s.get("breaks") or [])}
    brk = {
        "break_id": f"BRK_{uuid.uuid4().hex[:8].upper()}",
        "start_date": start.isoformat(),
        "end_date": end.isoformat() if end else None,
        "status": "active",
        "applied_on": clock.real_today().isoformat(),
        "resumed_on": None,
        "note": req.note or ""
    }
    s.setdefault("breaks", []).append(brk)
    _save_student_status_change(s, "APPLY_STUDENT_BREAK", before, _months_between(start, end))
    return {"status": "success", "student_id": student_id, "break": brk}


@router.post("/api/master/students/{student_id}/break/{break_id}/resume")
def resume_student_break(student_id: str, break_id: str, req: ResumeBreakRequest):
    """The admin confirms the student is back (early, on time or late); scheduling includes them from return_date."""
    s = _stored_student_or_404(student_id)
    brk = next((b for b in s.get("breaks") or [] if b.get("break_id") == break_id), None)
    if brk is None or brk.get("status") != "active":
        raise HTTPException(status_code=404, detail="No active break with that id.")
    back = _parse_day(req.return_date, "Return date") or clock.today()
    start = _parse_day(brk["start_date"], "Start date")
    if back < start:
        raise HTTPException(status_code=400, detail="The return date is before the break started; cancel the break instead.")
    before = {"breaks": copy.deepcopy(s.get("breaks") or [])}
    brk["status"] = "resumed"
    brk["resumed_on"] = back.isoformat()
    _save_student_status_change(s, "RESUME_STUDENT_BREAK", before, _months_between(min(start, back), back))
    return {"status": "success", "student_id": student_id, "break": brk}


@router.post("/api/master/students/{student_id}/break/{break_id}/cancel")
def cancel_student_break(student_id: str, break_id: str):
    """Removes a break that should not have been applied (it stays in the history as cancelled)."""
    s = _stored_student_or_404(student_id)
    brk = next((b for b in s.get("breaks") or [] if b.get("break_id") == break_id), None)
    if brk is None or brk.get("status") == "cancelled":
        raise HTTPException(status_code=404, detail="No break with that id.")
    before = {"breaks": copy.deepcopy(s.get("breaks") or [])}
    brk["status"] = "cancelled"
    start = _parse_day(brk["start_date"], "Start date")
    _save_student_status_change(s, "CANCEL_STUDENT_BREAK", before,
                                _months_between(start, _parse_day(brk.get("end_date"), "End date")))
    return {"status": "success", "student_id": student_id, "break": brk}


class ExtendBreakRequest(BaseModel):
    end_date: str


@router.post("/api/master/students/{student_id}/break/{break_id}/extend")
def extend_student_break(student_id: str, break_id: str, req: ExtendBreakRequest):
    """Clevermate (features/06 C3): a new expected end for a break that is still running (never resumes the student)."""
    from app.engine.student_status import validate_new_break
    s = _stored_student_or_404(student_id)
    brk = next((b for b in s.get("breaks") or [] if b.get("break_id") == break_id), None)
    if brk is None or brk.get("status") != "active":
        raise HTTPException(status_code=404, detail="No active break with that id.")
    start = _parse_day(brk["start_date"], "Start date")
    end = _parse_day(req.end_date, "End date")
    if end is None or end < start:
        raise HTTPException(status_code=400, detail="The new end date must be on or after the break's start date.")
    others = [b for b in s.get("breaks") or [] if b is not brk]
    problem = validate_new_break(dict(s, breaks=others), start, end)
    if problem:
        raise HTTPException(status_code=400, detail=f"Break not extended. {problem}")
    before = {"breaks": copy.deepcopy(s.get("breaks") or [])}
    old_end = brk.get("end_date")
    brk["end_date"] = end.isoformat()
    brk.setdefault("extensions", []).append({"from": old_end, "to": end.isoformat(), "on": clock.today().isoformat()})
    _save_student_status_change(s, "EXTEND_STUDENT_BREAK", before, _months_between(start, end))
    return {"status": "success", "student_id": student_id, "break": brk}


class BatchMembersRequest(BaseModel):
    add: List[str] = []
    remove: List[str] = []


@router.post("/api/master/batches/{batch_id}/members")
def batch_members_api(batch_id: str, req: BatchMembersRequest):
    """
    Clevermate (features/06 C1 / C3): releases or takes one seat in a master batch without re-sending the whole batch.
    A student joins only a batch of their own batch type, never over its maximum, and leaves any other batch (one active
    batch per student).
    """
    ensure_active_data()
    batches = load_master_batches_db()
    b = next((x for x in batches if x.get("batch_id") == batch_id), None)
    if b is None:
        raise HTTPException(status_code=404, detail=f"Batch {batch_id} not found.")
    students_by_id = {s["student_id"]: s for s in _m.ACTIVE_DATA["students"]}
    b_type = normalize_batch_type(b.get("batch_type"))
    drop = set(req.remove or [])
    ids = [x for x in (b.get("student_ids") or []) if x not in drop]
    added = []
    for sid in dict.fromkeys(req.add or []):
        if sid in ids:
            continue
        s = students_by_id.get(sid)
        if s is None:
            raise HTTPException(status_code=400, detail=f"Unknown student '{sid}'.")
        if normalize_batch_type(s.get("batch_type")) != b_type:
            raise HTTPException(status_code=400, detail=f"{s.get('student_name')} ({sid}) is a {s.get('batch_type')} student and cannot join a {b_type} batch.")
        ids.append(sid)
        added.append(sid)
    cap = int(b.get("capacity_max") or batch_max_capacity(b_type, _m.CURRENT_CONFIG) or 0)
    if added and cap and len(ids) > cap:
        raise HTTPException(status_code=400, detail=f"{b.get('batch_name')} is full ({len(ids) - len(added)} of {cap}).")
    before = {"student_ids": list(b.get("student_ids") or [])}
    for other in batches:
        if other is b or not added or not set(added) & set(other.get("student_ids") or []):
            continue
        other["student_ids"] = [x for x in other.get("student_ids") or [] if x not in added]
        other["students"] = [x for x in other.get("students") or [] if x.get("student_id") not in added]
        other["student_count"] = len(other["student_ids"])
        save_single_batch_db(other)
    known = {x.get("student_id"): x for x in b.get("students") or []}
    b["student_ids"] = ids
    b["students"] = [known.get(sid) or {"student_id": sid, "student_name": (students_by_id.get(sid) or {}).get("student_name", sid),
                                        "student_level": (students_by_id.get(sid) or {}).get("student_level")} for sid in ids]
    b["student_count"] = len(ids)
    save_single_batch_db(b)
    log_audit_event_db(user="Admin", action="BATCH_MEMBERS", entity_type="BATCH", entity_id=batch_id, before=before,
                       after={"student_ids": ids, "added": added, "removed": sorted(drop)}, violated_rules=[],
                       source_page="Clevermate", month=clock.today().strftime("%Y-%m"))
    sync_active_schedule_master_data_soon()  # Clevermate (Fix round 1, 1.1): after the answer
    # Part A4: caches keyed on the change counter (v2 Action Center) follow a seat change at once
    ScheduleEventBus.emit_change(clock.today().strftime("%Y-%m"), student_ids=sorted(set(added) | set(drop)))
    return {"status": "success", "batch_id": batch_id, "batch_name": b.get("batch_name"), "student_ids": ids, "capacity_max": cap}


@router.post("/api/master/students/{student_id}/leave")
def mark_student_left(student_id: str, req: LeaveRequest):
    """
    Mark as Left: the student keeps their record and every class before left_date; from left_date they are out of
    scheduling, batches and the active student count. Nothing is deleted.
    """
    from app.engine.student_status import is_left
    s = _stored_student_or_404(student_id)
    if is_left(s):
        raise HTTPException(status_code=400, detail=f"{s.get('student_name')} is already marked as left.")
    left = _parse_day(req.left_date, "Leaving date")
    if left is None:
        raise HTTPException(status_code=400, detail="Choose the leaving date.")
    before = {"status": s.get("status"), "assigned_batch_id": s.get("assigned_batch_id")}
    s["status"] = "LEFT"
    s["left_date"] = left.isoformat()
    s["left_reason"] = req.reason or ""
    s.setdefault("status_history", []).append({"status": "LEFT", "date": left.isoformat(), "recorded_on": clock.real_today().isoformat(),
                                              "reason": req.reason or "", "batch": s.get("assigned_batch_id")})
    # Free the seat in master batches for new students
    for b in load_master_batches_db():
        if student_id in (b.get("student_ids") or []):
            b["student_ids"] = [x for x in b["student_ids"] if x != student_id]
            b["students"] = [x for x in b.get("students") or [] if x.get("student_id") != student_id]
            b["student_count"] = len(b["students"])
            save_single_batch_db(b)
    _save_student_status_change(s, "MARK_STUDENT_LEFT", before, _months_between(left, None))
    return {"status": "success", "student_id": student_id, "left_date": s["left_date"]}


@router.post("/api/master/students/{student_id}/reactivate")
def reactivate_student(student_id: str):
    """Brings a left student back as the same record (same id); their batch and classes are set up again by the admin."""
    from app.engine.student_status import is_left
    s = _stored_student_or_404(student_id)
    if not is_left(s):
        raise HTTPException(status_code=400, detail=f"{s.get('student_name')} is not marked as left.")
    before = {"status": s.get("status"), "left_date": s.get("left_date")}
    s.setdefault("status_history", []).append({"status": "ACTIVE", "date": clock.today().isoformat(),
                                              "recorded_on": clock.real_today().isoformat(), "reason": "Reactivated"})
    s["status"] = "ACTIVE"
    s.pop("left_date", None)
    _save_student_status_change(s, "REACTIVATE_STUDENT", before, _months_between(clock.today(), None))
    return {"status": "success", "student_id": student_id}


@router.post("/api/master/students/{student_id}/review")
def flag_student_for_review(student_id: str, req: ReviewNoteRequest):
    """Keeps the student in Attention Required with this note until the review is marked done."""
    s = _stored_student_or_404(student_id)
    note = (req.note or "").strip()
    if not note:
        raise HTTPException(status_code=400, detail="Write what needs to be checked.")
    before = {"review_note": s.get("review_note")}
    s["review_note"] = note
    _save_student_status_change(s, "FLAG_STUDENT_REVIEW", before, [clock.today().strftime("%Y-%m")])
    return {"status": "success", "student_id": student_id}


@router.post("/api/master/students/{student_id}/review/resolve")
def resolve_student_review(student_id: str):
    """Review done: the student leaves Attention Required (unless they are still short of classes)."""
    s = _stored_student_or_404(student_id)
    if not s.get("review_note"):
        raise HTTPException(status_code=400, detail=f"{s.get('student_name')} has no open review.")
    before = {"review_note": s.get("review_note")}
    s.pop("review_note", None)
    s.setdefault("status_history", []).append({"status": "REVIEWED", "date": clock.today().isoformat(),
                                              "recorded_on": clock.real_today().isoformat(), "reason": before["review_note"]})
    _save_student_status_change(s, "RESOLVE_STUDENT_REVIEW", before, [clock.today().strftime("%Y-%m")])
    return {"status": "success", "student_id": student_id}


@router.get("/api/master/students-left")
def list_left_students():
    from app.engine.student_status import is_left
    left = [s for s in load_master_data_db(include_inactive=True).get("students", []) if is_left(s)]
    return {"students": sorted(left, key=lambda x: (x.get("left_date") or "", x.get("student_name") or "")), "count": len(left)}


@router.post("/api/master/student/convert-batch")
def convert_student_batch_api(req: ConvertBatchRequest):
    ensure_active_data()
    student_map = {s["student_id"]: s for s in _m.ACTIVE_DATA["students"]}
    eff = get_effective_schedule(req.month)
    all_classes = eff.get("scheduled_classes", [])
    if req.dry_run:
        import copy as _copy
        student_map = _copy.deepcopy(student_map)
        all_classes = _copy.deepcopy(all_classes)
    res = handle_batch_type_conversion(
        student_id=req.student_id,
        new_batch_type=req.new_batch_type,
        all_classes=all_classes,
        student_master_map=student_map,
        month=req.month,
        effective_date=(req.effective_date or None),
        dry_run=req.dry_run
    )
    if res.get("status") == "error":
        raise HTTPException(status_code=400, detail=res.get("message"))
    if req.dry_run:
        return res
    sync_active_schedule_master_data_soon()  # Clevermate (Fix round 1, 1.1): after the answer
    ScheduleEventBus.emit_change(req.month, student_ids=[req.student_id])
    return res


@router.post("/api/master/student/change-level")
def change_student_level_api(req: ChangeLevelRequest):
    ensure_active_data()
    student_map = {s["student_id"]: s for s in _m.ACTIVE_DATA["students"]}
    eff = get_effective_schedule(req.month)
    all_classes = eff.get("scheduled_classes", [])
    res = handle_student_level_change(
        student_id=req.student_id,
        new_level=req.new_level,
        reason=req.reason or "Administrative level progression",
        all_classes=all_classes,
        student_master_map=student_map
    )
    if res.get("status") == "error":
        raise HTTPException(status_code=400, detail=res.get("message"))
    sync_active_schedule_master_data()
    ScheduleEventBus.emit_change(req.month, student_ids=[req.student_id])
    return res


@router.post("/api/master/coaches")
def save_master_coach(req: MasterCoachRequest):
    ensure_active_data()
    c_dict = req.model_dump()
    canon_name = resolve_coach_canonical_name(req.coach_name)
    c_dict["coach_name"] = canon_name
    # Fields the form does not send (removed levels, status, history) stay as stored
    stored = next((c for c in _m.ACTIVE_DATA["coaches"] if resolve_coach_canonical_name(c.get("coach_name", "")) == canon_name), None)
    for key, value in (stored or {}).items():
        c_dict.setdefault(key, value)
    # The coordinator (HOPE) is stored as a coordinator: no teaching levels, tournaments only
    if is_non_teaching_staff(canon_name):
        c_dict.update({"role": "Coordinator", "is_coordinator": True, "levels_handled": [], "tournament_role": "Tournament only"})
    else:
        c_dict.setdefault("role", "Coach")
    _m.ACTIVE_DATA["coaches"] = [c for c in _m.ACTIVE_DATA["coaches"] if resolve_coach_canonical_name(c["coach_name"]) != canon_name]
    _m.ACTIVE_DATA["coaches"].append(c_dict)
    from app.storage.database import save_single_coach_db
    save_single_coach_db(c_dict)
    # A brand-new coach becomes qualified for the levels on their record (config.coach_priority is the only source)
    onboard_new_coaches(_m.ACTIVE_DATA["coaches"])
    # An existing trainer's form levels are applied to the matrix: a new level puts them last in it, a level taken
    # off removes them (others move up). Order inside a level only changes through the matrix arrows.
    if not is_non_teaching_staff(canon_name) and stored is not None:
        in_matrix = {lvl for lvl, rows in get_authoritative_priority_matrix(_m.ACTIVE_DATA["coaches"]).items()
                     if any(r["coach_name"] == canon_name for r in rows)}
        wanted = {l for l in (req.levels_handled or []) if l in official_levels()}
        try:
            for lvl in sorted(wanted - in_matrix):
                _m.ACTIVE_DATA["coaches"] = add_coach_to_level_priority(_m.ACTIVE_DATA["coaches"], level=lvl, target_coach_name=canon_name)
        except ValueError as ve:
            raise HTTPException(status_code=400, detail=str(ve))
        for lvl in sorted(in_matrix - wanted):
            _m.ACTIVE_DATA["coaches"] = remove_coach_from_level_priority(_m.ACTIVE_DATA["coaches"], level=lvl, target_coach_name=canon_name)
    persist_current_config()
    mirror_priorities_to_coaches()
    c_dict = next((c for c in _m.ACTIVE_DATA["coaches"] if resolve_coach_canonical_name(c.get("coach_name", "")) == canon_name), c_dict)
    sync_active_schedule_master_data()
    ScheduleEventBus.emit_change(current_month(), coach_ids=[canon_name])
    return {"status": "success", "coach": c_dict}


def _matrix_edits_refused() -> None:
    """Clevermate keeps the coach priority lists in its database (Coaches → Coach priority, audited); the configuration is
    rebuilt from there on every request, so an edit here would be lost. Refused with the place to go (Phase 8)."""
    from app.clevermate_config import clevermate_profile_active
    if clevermate_profile_active():
        raise HTTPException(status_code=410, detail="Coach priority is edited in Coaches → Coach priority.")


@router.get("/api/master/coaches/priority-matrix")
def get_coach_priority_matrix_api():
    """
    Returns the centralized Trainer Qualification & Priority Matrix for all 8 academy levels.
    Single Source of Truth:
    - Exactly the qualified coaches for each level, in rank order (Primary, Priority 2..N).
    - Fully dynamic, persisted in SQLite, real-time synchronized with engine and config.
    """
    ensure_active_data()
    matrix = get_authoritative_priority_matrix(_m.ACTIVE_DATA["coaches"])
    return format_priority_matrix_response(matrix)


@router.post("/api/master/coaches/priority/move")
def move_coach_priority_api(req: CoachPriorityMoveRequest):
    """
    Moves coach up or down by 1 position within a level's priority sequence.
    Swaps with adjacent coach, preserves 1..N sequence without gaps or duplicates,
    persists immediately in SQLite, and emits real-time event.
    """
    _matrix_edits_refused()
    ensure_active_data()
    try:
        updated, new_prios = move_coach_level_priority(
            _m.ACTIVE_DATA["coaches"],
            level=req.level,
            target_coach_name=req.coach_name,
            direction=req.direction
        )
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))

    _m.ACTIVE_DATA["coaches"] = updated
    persist_current_config()
    mirror_priorities_to_coaches()
    matrix = get_authoritative_priority_matrix(updated)
    sync_active_schedule_master_data()
    ScheduleEventBus.emit_change(current_month(), coach_ids=[resolve_coach_canonical_name(req.coach_name)])
    resp = format_priority_matrix_response(matrix)
    resp.update({"level": req.level, "coaches": updated})
    return resp


@router.post("/api/master/coaches/priority")
def update_coach_priority_api(req: CoachPriorityRequest):
    _matrix_edits_refused()
    ensure_active_data()
    try:
        updated = reorder_coach_level_priorities(
            _m.ACTIVE_DATA["coaches"],
            level=req.level,
            target_coach_name=req.coach_name,
            new_priority=req.new_priority
        )
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))

    _m.ACTIVE_DATA["coaches"] = updated
    persist_current_config()
    mirror_priorities_to_coaches()
    matrix = get_authoritative_priority_matrix(updated)
    sync_active_schedule_master_data()
    ScheduleEventBus.emit_change(current_month(), coach_ids=[resolve_coach_canonical_name(req.coach_name)])
    resp = format_priority_matrix_response(matrix)
    resp.update({"coaches": updated})
    return resp


@router.delete("/api/master/coaches/priority")
def delete_coach_priority_api(level: str, coach_name: str):
    _matrix_edits_refused()
    ensure_active_data()
    updated = remove_coach_from_level_priority(
        _m.ACTIVE_DATA["coaches"],
        level=level,
        target_coach_name=coach_name
    )
    _m.ACTIVE_DATA["coaches"] = updated
    persist_current_config()
    mirror_priorities_to_coaches()
    matrix = get_authoritative_priority_matrix(updated)
    sync_active_schedule_master_data()
    ScheduleEventBus.emit_change(current_month(), coach_ids=[resolve_coach_canonical_name(coach_name)])
    resp = format_priority_matrix_response(matrix)
    resp.update({"coaches": updated})
    return resp


@router.post("/api/master/coaches/priority/add")
def add_coach_priority_api(req: CoachPriorityAddRequest):
    _matrix_edits_refused()
    ensure_active_data()
    try:
        updated = add_coach_to_level_priority(
            _m.ACTIVE_DATA["coaches"],
            level=req.level,
            target_coach_name=req.coach_name,
            new_priority=req.new_priority
        )
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))

    _m.ACTIVE_DATA["coaches"] = updated
    persist_current_config()
    mirror_priorities_to_coaches()
    matrix = get_authoritative_priority_matrix(updated)
    sync_active_schedule_master_data()
    ScheduleEventBus.emit_change(current_month(), coach_ids=[resolve_coach_canonical_name(req.coach_name)])
    resp = format_priority_matrix_response(matrix)
    resp.update({"coaches": updated})
    return resp


@router.delete("/api/master/coaches/{coach_name}")
def delete_master_coach(coach_name: str, scope: str = Query(default="remove_from_schedule")):
    """
    Deletes, archives, or removes a coach with safe historical schedule preservation (Sections 3, 5, 6).
    - Preserves all completed historical classes under the original coach.
    - Routes upcoming classes to Attention Required for reassignment.
    - Records audit details in deleted_records table.
    """
    ensure_active_data()
    canon_name = resolve_coach_canonical_name(coach_name)
    existing_coach = next((c for c in _m.ACTIVE_DATA["coaches"] if resolve_coach_canonical_name(c.get("coach_name", "")).lower() == canon_name.lower()), None)
    
    # Calculate affected upcoming classes vs preserved historical classes
    hist_count = 0
    upc_count = 0
    now = clock.now()
    today_str = now.strftime("%Y-%m-%d")
    # This month's past classes plus every scheduled month from now on
    months = sorted({b.get("month") for b in list_active_baselines_db() if b.get("month", "") >= today_str[:7]} | {today_str[:7]})
    try:
        all_cls = [c for m in months for c in get_effective_schedule(m).get("scheduled_classes", [])]
        now_min = now.hour * 60 + now.minute
        for cls in all_cls:
            if resolve_coach_canonical_name(cls.get("coach_name", "")).lower() == canon_name.lower():
                c_dt = cls.get("date", "")
                c_tm = parse_time_to_minutes(cls.get("time_slot", "")) or 0
                if c_dt > today_str or (c_dt == today_str and c_tm > now_min):
                    upc_count += 1
                else:
                    hist_count += 1
    except Exception:
        pass

    _m.ACTIVE_DATA["coaches"] = [
        c for c in _m.ACTIVE_DATA["coaches"] 
        if c.get("coach_name", "").strip().lower() not in [coach_name.strip().lower(), canon_name.lower()]
        and resolve_coach_canonical_name(c.get("coach_name", "")) != canon_name
    ]
    from app.storage.database import delete_single_coach_db, save_deleted_record_db
    delete_single_coach_db(coach_name)
    delete_single_coach_db(canon_name)
    
    # Audit log in deleted_records table (Section 3)
    rec_id = f"DEL_COACH_{canon_name.upper()}_{uuid.uuid4().hex[:6]}"
    scope_clean = scope if scope in ["remove_from_schedule", "archive", "permanent"] else "remove_from_schedule"
    save_deleted_record_db({
        "record_id": rec_id,
        "record_type": "coach",
        "record_name": canon_name,
        "deletion_scope": scope_clean,
        "deleted_by": "Admin",
        "affected_future_classes": upc_count,
        "historical_classes_preserved": hist_count,
        "notes": f"Coach {canon_name} removed with scope '{scope_clean}'. {hist_count} completed classes preserved under Coach {canon_name}. {upc_count} upcoming classes routed to Attention Required for reassignment.",
        "data": existing_coach or {"coach_name": canon_name}
    })

    sync_active_schedule_master_data()
    for m in months:
        ScheduleEventBus.emit_change(m, coach_ids=[canon_name])
    return {
        "status": "success",
        "deleted_coach_name": canon_name,
        "scope": scope_clean,
        "deletion_scope": scope_clean,
        "affected_future_classes": upc_count,
        "historical_classes_preserved": hist_count,
        "record_id": rec_id
    }


@router.get("/api/coach-availability")
def get_coach_availability_api(
    month: Optional[str] = Query(default=None),
    date: Optional[str] = None,
    coach_name: Optional[str] = None,
    level: Optional[str] = None,
    day: Optional[str] = None,
    status: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None
):
    """
    Returns date-specific coach availability, preferred hours, existing engagements,
    and remaining 1-hour slots calculated accurately against scheduling constraints.
    """
    month = month or current_month()
    from app.engine.coach_availability_service import calculate_coach_availability_records
    records = calculate_coach_availability_records(
        month=month,
        filter_date=date,
        filter_coach=coach_name,
        filter_level=level,
        filter_day=day,
        filter_status=status,
        start_date=start_date,
        end_date=end_date
    )
    return {
        "month": month,
        "total_records": len(records),
        "records": records
    }


def _deleted_at_key(value: Any) -> str:
    """deleted_at is saved as "YYYY-MM-DD hh:mm AM" (or ISO): an ISO string sorts by time, the 12-hour text does not."""
    from datetime import datetime as _dt
    text = str(value or "")
    for fmt in ("%Y-%m-%d %I:%M %p", "%Y-%m-%d %I:%M:%S %p"):
        try:
            return _dt.strptime(text, fmt).isoformat()
        except ValueError:
            pass
    return text


@router.get("/api/deleted-records")
def get_deleted_records_api():
    """Returns all deleted and archived records with their audit trails and scopes."""
    from app.storage.database import get_deleted_records_db
    records = get_deleted_records_db()
    records.sort(key=lambda r: _deleted_at_key(r.get("deleted_at")), reverse=True)    # newest first, by real time
    return {
        "status": "success",
        "total": len(records),
        "records": records
    }


@router.post("/api/deleted-records")
def save_deleted_record_api(req: DeletedRecordRequest):
    """Saves or logs a deleted/archived record."""
    from app.storage.database import save_deleted_record_db
    rec_id = save_deleted_record_db(req.model_dump())
    return {"status": "success", "record_id": rec_id}


@router.post("/api/deleted-records/{record_id}/scope")
def update_deleted_record_scope_api(record_id: str, new_scope: str = Body(..., embed=True)):
    """Updates the deletion scope of an existing record (e.g. archive -> permanent)."""
    from app.storage.database import update_deleted_record_scope_db
    update_deleted_record_scope_db(record_id, new_scope)
    return {"status": "success", "record_id": record_id, "new_scope": new_scope}


@router.post("/api/deleted-records/{record_id}/restore")
def restore_deleted_record_api(record_id: str):
    """Restores an archived or removed coach, batch, or class back into active academy operations."""
    from app.storage.database import claim_deleted_record_restore_db, get_deleted_records_db, update_deleted_record_scope_db
    records = get_deleted_records_db()
    target = next((r for r in records if r["record_id"] == record_id), None)
    if not target:
        raise HTTPException(status_code=404, detail="Deleted record not found")
    if target.get("record_type") not in ("coach", "student", "batch"):
        raise HTTPException(status_code=400, detail=f"{target.get('record_name')} cannot be restored from this list.")
    if target.get("record_type") == "coach" and not (target.get("data") or {}).get("coach_name"):
        # Never invent a coach's levels and limits: without the saved copy there is nothing true to bring back
        raise HTTPException(status_code=400, detail=f"{target.get('record_name')} has no saved copy to restore. Add the coach again in Coaches.")
    # Claimed first, in one UPDATE: a second Restore (double click, two tabs) is refused instead of restoring twice
    was = claim_deleted_record_restore_db(record_id)
    if was is None:
        raise HTTPException(status_code=409, detail=f"{target.get('record_name')} was already restored.")
    try:
        return _restore_deleted_record(record_id, target)
    except Exception:
        update_deleted_record_scope_db(record_id, was)    # nothing came back: the record stays restorable
        raise


def _restore_deleted_record(record_id: str, target: Dict[str, Any]) -> Dict[str, Any]:
    from app.storage.database import save_single_coach_db
    r_type = target.get("record_type")
    r_data = target.get("data") or {}
    r_name = target.get("record_name")
    
    if r_type == "coach":
        coach_dict = r_data
        save_single_coach_db(coach_dict)
        ensure_active_data()
        _m.ACTIVE_DATA["coaches"] = [c for c in _m.ACTIVE_DATA["coaches"] if resolve_coach_canonical_name(c.get("coach_name", "")).lower() != r_name.lower()]
        _m.ACTIVE_DATA["coaches"].append(coach_dict)
        sync_active_schedule_master_data()
        ScheduleEventBus.emit_change(current_month(), coach_ids=[r_name])
        return {"status": "success", "message": f"Coach {r_name} restored to active coaching roster.", "coach": coach_dict}
    elif r_type == "student":
        # Restore from the deleted_records snapshot: the student comes back active (no archive status)
        # and rejoins the batch it was unlinked from
        import copy
        from app.storage.database import save_single_student_db, save_single_batch_db
        student_dict = copy.deepcopy(r_data)
        student_dict.pop("status", None)
        s_id = student_dict.get("student_id")
        if not s_id:
            raise HTTPException(status_code=400, detail=f"Deleted record {record_id} has no student snapshot to restore.")
        student_dict.setdefault("student_name", s_id)
        save_single_student_db(student_dict)
        ensure_active_data()
        b_id = student_dict.get("assigned_batch_id")
        for b in _m.ACTIVE_DATA.get("batches", []):
            if b_id and b.get("batch_id") == b_id and s_id not in b.get("student_ids", []):
                b["student_ids"] = list(b.get("student_ids", [])) + [s_id]
                if isinstance(b.get("students"), list):
                    b["students"].append({
                        "student_id": s_id,
                        "student_name": student_dict.get("student_name", s_id),
                        "student_level": student_dict.get("student_level", b.get("level")),
                        "rating": student_rating(student_dict, "-"),
                        "fixed_trainer": b.get("fixed_trainer", "Unassigned")
                    })
                    b["student_count"] = len(b["students"])
                save_single_batch_db(b)
        sync_active_schedule_master_data()
        ScheduleEventBus.emit_change(current_month(), student_ids=[s_id])
        return {"status": "success", "message": f"Student {r_name} restored to active students.", "student": student_dict}
    elif r_type == "batch":
        from app.storage.database import save_single_batch_db
        if r_data:
            batch_dict = dict(r_data)
            batch_dict.pop("status", None)
            save_single_batch_db(batch_dict)
            _m.ACTIVE_DATA["batches"] = [b for b in _m.ACTIVE_DATA.get("batches", []) if b.get("batch_id") != batch_dict.get("batch_id")] + [batch_dict]
        ScheduleEventBus.emit_change(current_month())
        return {"status": "success", "message": f"Batch {r_name} restored to active batches."}
    raise HTTPException(status_code=400, detail=f"{r_name} cannot be restored from this list.")


@router.delete("/api/deleted-records/{record_id}/permanent")
def permanently_delete_record_api(record_id: str):
    """Permanently deletes record from database audit logs after explicit confirmation."""
    from app.storage.database import permanently_delete_record_db
    permanently_delete_record_db(record_id)
    return {"status": "success", "deleted_record_id": record_id}


@router.get("/api/download-template")
def download_excel_template():
    sample_path = os.path.join(BASE_DIR, "sample_data", "template.xlsx")
    if not os.path.exists(sample_path):
        raise HTTPException(status_code=404, detail="The import template is not installed on this server.")
    return FileResponse(
        path=sample_path,
        filename="academy_import_template.xlsx",
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )


class ForgetRequest(BaseModel):
    student_ids: List[str] = []
    coach_names: List[str] = []


@router.post("/api/master/forget")
def forget_people(req: ForgetRequest):
    """
    Clevermate force delete (owner 2026-12-04): forget permanently deleted students (codes) and coaches (engine names)
    in every stored structure — batches, month plans, saved runs, changes, assignments, recycle bin — so no build or
    republish brings their classes back. Called by the Clevermate server only (never through the page proxy).
    """
    from app.storage.forget import forget_people_db
    students = [s for s in (req.student_ids or []) if str(s or "").strip()][:5000]
    coaches = [c for c in (req.coach_names or []) if str(c or "").strip()][:500]
    result = forget_people_db(students, coaches)
    _m.ACTIVE_DATA["students"] = [s for s in _m.ACTIVE_DATA.get("students", [])
                                  if str(s.get("student_id") or "").strip().upper() not in set(result["students"])]
    _m.ACTIVE_DATA["coaches"] = [c for c in _m.ACTIVE_DATA.get("coaches", [])
                                 if str(c.get("coach_name") or "").strip().upper() not in set(result["coaches"])]
    if result["changed"]:
        log_audit_event_db(user="Clevermate", action="FORGET_PEOPLE", entity_type="DATABASE", entity_id="FORGET",
                           before={}, after={"students": len(students), "coaches": len(coaches), "changed": result["changed"]},
                           violated_rules=[], source_page="Clevermate", month=current_month())
        months = sorted({b.get("month") for b in list_active_baselines_db() if b.get("month")} | {current_month()})
        for m in months:
            ScheduleEventBus.emit_change(m)
    return {"status": "success", **result}


@router.post("/api/master/clear-all")
@router.delete("/api/master/all")
def clear_all_master_data():
    """
    Wipes all master students, coaches, batches, and generated schedules completely,
    returning the academy to a 100% clean state ready to restart from scratch.
    """
    _m.ACTIVE_DATA = {
        "students": [],
        "coaches": [],
        "batches": [],
        "schedules": {},
        "parsing_errors": [],
        "filename": "Empty (Clean Slate)",
        "upload_timestamp": ""
    }
    backup_path = backup_database_db(label="before_clear_all")
    clear_all_master_data_db()
    log_audit_event_db(
        user="Admin", action="CLEAR_ALL", entity_type="DATABASE", entity_id="ALL",
        before={"backup": os.path.basename(backup_path) if backup_path else None}, after={},
        violated_rules=[], source_page="Students and coaches", month=default_month()
    )
    ScheduleEventBus.emit_change(current_month())
    return {
        "status": "success",
        "message": "All master students, coaches, batches, and schedules have been wiped cleanly. Ready for scratch setup.",
        "backup": os.path.basename(backup_path) if backup_path else None
    }
