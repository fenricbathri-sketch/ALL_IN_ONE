"""
The tick box on a card (owner 2026-12-21): "once the admin has looked at it and does not want it, the admin ticks it and it
vanishes; if it gets an update it can show again".

One tick = what the card said when it was ticked: `facts` (one short text) and `parts` (a list of small texts, one per
class, date, student …). The card stays hidden while the facts are the same and it has no part that was not there before.
Parts may only go away — a date that has passed never brings a card back, a new date or a new student does.

A tick is dropped as soon as its problem is gone or has changed, so the same problem coming back later is shown again.
Batch ideas and merge ideas are the exception (they come and go while the plans are being worked out): their tick is kept.

Kept per month in active_metadata under "action_ticked:<month>" (Clear all removes every "action_…" key). A tick hides a
card only: the student is still short of classes for the capacity page, the vacant batches and every report.
"""
import hashlib
import threading
from datetime import datetime
from typing import Any, Dict, Iterable, List, Tuple

from app.engine import clock
from app.storage.database import get_metadata_json_db, set_metadata_json_db

SCOPES = ("AC", "WT", "VB")             # Action Center card, waiting-list card, vacant batch
_KEEP_WHEN_GONE = ("AC|batch_idea|", "AC|merge_idea|")
MAX_TICKS, MAX_PARTS, MAX_TEXT = 500, 1000, 300
GRACE_S = 120                            # a slow read that began before the tick must not take it for an old one
_LOCK = threading.Lock()


def _key(month: str) -> str:
    return f"action_ticked:{month}"


def short_hash(value: Any) -> str:
    return hashlib.sha1(str(value).encode("utf-8")).hexdigest()[:12]


def make(scope: str, *name: Any, facts: Iterable[Any] = (), parts: Iterable[Any] = ()) -> Dict[str, Any]:
    return {"key": "|".join([scope, *(str(n or "") for n in name)])[:MAX_TEXT], "facts": "|".join(str(f) for f in facts)[:MAX_TEXT],
            "parts": sorted({str(p)[:MAX_TEXT] for p in parts})}


def load(month: str) -> Dict[str, Dict[str, Any]]:
    rows = get_metadata_json_db(_key(month), {}) or {}
    return rows if isinstance(rows, dict) else {}


def _same(tick: Dict[str, Any], stored: Dict[str, Any]) -> bool:
    return stored.get("facts") == tick["facts"] and set(tick["parts"]) <= set(stored.get("parts") or [])


def _age_s(stored: Dict[str, Any]) -> float:
    try:
        return abs((clock.real_now() - datetime.fromisoformat(str(stored.get("at")))).total_seconds())
    except (TypeError, ValueError):
        return float(GRACE_S)


def save(month: str, tick: Dict[str, Any], title: str, note: str = "") -> None:
    """`tick` is the one the card carried when the admin saw it, so a card that changed meanwhile simply stays on screen."""
    if not str(tick.get("key") or "").startswith(tuple(f"{s}|" for s in SCOPES)):
        raise ValueError("Not a card that can be ticked.")
    with _LOCK:
        rows = load(month)
        rows.pop(tick["key"], None)      # ticked again: the newest last
        rows[tick["key"]] = {"facts": tick["facts"], "parts": tick["parts"], "title": title[:MAX_TEXT], "note": note[:MAX_TEXT],
                             "at": clock.real_now().isoformat(timespec="seconds")}
        set_metadata_json_db(_key(month), dict(list(rows.items())[-MAX_TICKS:]))


def remove(month: str, key: str) -> bool:
    with _LOCK:
        rows = load(month)
        if rows.pop(key, None) is None:
            return False
        set_metadata_json_db(_key(month), rows)
        return True


def split(month: str, cards: List[Dict[str, Any]], scope: str) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """(cards to show, ticked-off cards newest first). `cards` must be every card of the scope: ticks without one are dropped."""
    rows = {k: v for k, v in load(month).items() if k.startswith(f"{scope}|")}
    if not rows:
        return cards, []
    hidden = {c["tick"]["key"] for c in cards if c["tick"]["key"] in rows and _same(c["tick"], rows[c["tick"]["key"]])}
    stale = {k: v for k, v in rows.items() if k not in hidden and not k.startswith(_KEEP_WHEN_GONE) and _age_s(v) >= GRACE_S}
    if stale:
        with _LOCK:
            now = load(month)
            left = {k: v for k, v in now.items() if stale.get(k) != v}     # one ticked again meanwhile is kept
            if len(left) != len(now):
                set_metadata_json_db(_key(month), left)
    ticked = [{"key": k, "title": rows[k].get("title") or "", "note": rows[k].get("note") or "", "at": rows[k].get("at")} for k in rows if k in hidden]
    return [c for c in cards if c["tick"]["key"] not in hidden], ticked[::-1]
