"""
Layer 1 when a coach may have several classes at once (Academy Configuration: "One class at a time" OFF, coach_capacity.py).
Used by cpsat.py only then; with one class at a time the model is the one it has always been.

Joining a class that is there or opening a new one must leave every minute of the coach's day inside the same limits that
coach_capacity.clash reads: what may run beside what, the most classes, the most students together.
"""
from collections import defaultdict
from dataclasses import replace
from typing import Any, Dict, Iterable, List, Set, Tuple

from ortools.sat.python import cp_model

from app.engine.coach_capacity import Busy, clash, limits_of, too_many_students
from app.engine_v2.solver.model import MonthModel, Session


def _new_class(mm: MonthModel, sess: Session, students: int) -> Busy:
    return Busy(sess.start, mm.duration, f"new{sess.idx}", (sess.level,), sess.btype, students)


class GreedyDay:
    """The greedy start answer: may this student join / open that class beside what the coach has by now?"""

    def __init__(self, mm: MonthModel, taken: Dict[int, int]):
        self.mm, self.taken = mm, taken
        self.opened: Dict[Tuple[str, str], List[Session]] = defaultdict(list)
        self.join_of = {cls.class_id: s.idx for s in mm.sessions if s.kind == "join" for cls in s.class_by_date.values()}

    def _day(self, coach: str, weekday: str, d: str) -> List[Busy]:
        there = [replace(b, students=b.students + self.taken[self.join_of[b.class_id]]) if b.class_id in self.join_of else b
                 for b in self.mm.coach_busy.get((coach, d), [])]
        return there + [_new_class(self.mm, s, self.taken[s.idx]) for s in self.opened[(coach, weekday)] if d in s.dates]

    def fits(self, sess: Session, dates: Iterable[str], opens: bool) -> bool:
        config = self.mm.parallel
        for d in (sess.dates if opens else dates):
            day = self._day(sess.coach, sess.weekday, d)
            if opens:
                if clash(sess.coach, _new_class(self.mm, sess, 1), day, config):
                    return False
                continue
            mine = sess.class_by_date[d].class_id if sess.kind == "join" else f"new{sess.idx}"
            me = next((b for b in day if b.class_id == mine), None)
            if me is not None and too_many_students(sess.coach, replace(me, students=me.students + 1), [b for b in day if b is not me], config):
                return False
        return True


def add_limits(m: cp_model.CpModel, mm: MonthModel, u: Dict[int, Any], opens: Dict[int, Any],
               by_coach_day: Dict[Tuple[str, str], List[int]]) -> None:
    """In place of "one new class at a time" and of the classes in a row."""
    sessions, options, config, dur = mm.sessions, mm.options, mm.parallel, mm.duration
    Sum = cp_model.LinearExpr.sum
    joins: Dict[Tuple[str, str], List[int]] = defaultdict(list)
    for s in sessions:
        if s.kind == "join" and mm.by_session.get(s.idx):
            joins[(s.coach, s.weekday)].append(s.idx)

    for key in sorted(set(by_coach_day) | set(joins)):
        coach, _wd = key
        sids = by_coach_day.get(key, [])
        most, limit = limits_of(coach, config)
        one = {i: _new_class(mm, sessions[i], 1) for i in sids}
        for n, i in enumerate(sids):                                    # two new classes that can't be beside each other
            for j in sids[n + 1:]:
                if clash(coach, one[i], [one[j]], config):
                    m.add_at_most_one([opens[i], opens[j]])
        first = {}
        for i in sids:                                                  # the same class again only opens after the first
            s = sessions[i]
            same = (s.start, s.level, s.btype)
            if s.copy and same in first:
                m.add_implication(opens[i], opens[first[same]])
            first[same] = i

        done: Set[tuple] = set()
        in_class: Dict[Tuple[str, str], List[int]] = defaultdict(list)  # (class there, date) -> the options that join it
        for j in joins.get(key, []):
            for oi in mm.by_session[j]:
                for d in options[oi].dates:
                    in_class[(sessions[j].class_by_date[d].class_id, d)].append(oi)
        for d in sorted({d for i in list(sids) + joins.get(key, []) for d in sessions[i].dates}):
            there = mm.coach_busy.get((coach, d), [])
            new = [i for i in sids if d in sessions[i].dates]
            for minute in sorted({sessions[i].start for i in new} | {b.start for b in there}):
                inside = [i for i in new if sessions[i].start <= minute < sessions[i].start + dur]
                now = [b for b in there if b.start <= minute < b.end]
                room = max(0, most - len(now))
                if len(inside) > room and ("classes", tuple(inside), room) not in done:
                    done.add(("classes", tuple(inside), room))
                    m.add(Sum([opens[i] for i in inside]) <= room)
                if limit is None or len(inside) + len(now) < 2:
                    continue
                # each class at this minute: (open variable or None = it is there, students now, who may come, at most)
                each = [(opens[i], 0, [oi for oi in mm.by_session[i] if d in options[oi].dates], sessions[i].cap) for i in inside]
                for b in now:
                    who = in_class.get((b.class_id, d), [])
                    each.append((None, b.students, who, max((sessions[options[oi].sess].cap for oi in who), default=0)))
                if sum(n + most_new for _, n, _, most_new in each) <= limit:
                    continue
                seats = sorted(oi for _, _, who, _ in each for oi in who)
                left = max(0, limit - sum(n for _, n, _, _ in each))
                fits_alone = all(n + most_new <= limit for _, n, _, most_new in each)
                mark = ("students", tuple(seats), left, fits_alone, tuple(inside) if not fits_alone else ())
                if not seats or mark in done:
                    continue
                done.add(mark)
                if fits_alone or len(now) >= 2:
                    m.add(Sum([u[oi] for oi in seats]) <= left)
                    continue
                for a in range(len(each)):                              # one class alone may be bigger than the limit for two
                    for b in range(a + 1, len(each)):
                        both = [x for x in (each[a][0], each[b][0]) if x is not None]
                        m.add(Sum([u[oi] for oi in seats]) <= left).only_enforce_if(both)

    # Classes in a row: several at the same time are one. A start counts once, whoever is taught.
    for (coach, wd), sids in sorted(by_coach_day.items()):
        n = mm.coach_in_a_row.get(coach)
        if not n:
            continue
        taught: Dict[int, Any] = {}
        for t in sorted({sessions[i].start for i in sids}):
            here = [opens[i] for i in sids if sessions[i].start == t]
            taught[t] = here[0] if len(here) == 1 else m.new_bool_var(f"at_{coach}_{wd}_{t}")
            if len(here) > 1:
                for x in here:
                    m.add_implication(x, taught[t])
        done = set()
        for d in sorted({d for i in sids for d in sessions[i].dates}):
            new = {sessions[i].start for i in sids if d in sessions[i].dates}
            there = set(mm.coach_existing.get((coach, d), []))
            for w in sorted(new | there):
                fixed = sum(1 for t in there if w <= t <= w + n * dur)
                inside = tuple(t for t in sorted(new) if w <= t <= w + n * dur and (t not in there or fixed > n))
                room = max(0, n - fixed)
                if len(inside) > room and (inside, room) not in done:
                    done.add((inside, room))
                    m.add(Sum([taught[t] for t in inside]) <= room)
