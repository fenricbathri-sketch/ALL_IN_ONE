"""
The guard of the dynamic academy (docs/PLAN_DYNAMIC_ACADEMY.md), the engine's half of web/server/lib/fixedValues.test.ts: counts the
values that are still written in the engine's code although every academy has its own. A number may only go down: when a step removes
some, lower it here. Never raise one to get a change through; ask config.py (normalize_batch_type, is_one_on_one, main_batch_type,
batch_type_label) or reason_text.type_words. Comments and docstrings don't count.
"""
import ast
import os
import re

APP = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "app")


def strings(path):
    """Every text in the code of one file (also the fixed parts of an f-string), without the docstrings."""
    with open(path, encoding="utf-8-sig") as f:
        tree = ast.parse(f.read())
    skip = {id(n.value) for n in ast.walk(tree) if isinstance(n, ast.Expr) and isinstance(n.value, ast.Constant)}
    skip |= {id(c) for n in ast.walk(tree) if isinstance(n, ast.FormattedValue) and n.format_spec for c in ast.walk(n.format_spec)}   # the g of {x:g}
    return [n.value for n in ast.walk(tree) if isinstance(n, ast.Constant) and isinstance(n.value, str) and id(n) not in skip]


def count(pattern, *, flags=0):
    found = {}
    for folder, _, files in os.walk(APP):
        for name in files:
            if name.endswith(".py"):
                path = os.path.join(folder, name)
                n = sum(len(re.findall(pattern, s, flags)) for s in strings(path))
                if n:
                    found[os.path.relpath(path, APP).replace(os.sep, "/")] = n
    return found


# The Clevermate standard itself, and the built-in test academy (config.SystemConfig(), used by tests only): its three types, its
# names of batches and its eight levels.
STANDARD, TEST_ACADEMY = "academy_defaults.py", ("config.py", "constants/batch_naming.py", "constants/levels.py")


def test_batch_type_letters_are_only_in_the_standard_and_the_test_academy():
    assert count(r"\A[GSLI]\Z|\A[gli]\Z") == LETTERS   # (a lone "s" is the ending of a plural)


def test_batch_type_names_are_only_in_the_standard_and_the_test_academy():
    assert count(r"\b(?:Squad|Limited|Individual)\b|\bGroup(?= (?:class|Batch|batch|student|min|max|Session|/)|/|:|\Z)") == NAMES


def test_no_pattern_with_the_three_letters():
    assert count(r"\[(?:GLI|GIL|GSI|LGI)(?:gli|gil|gsi|lgi)?\]") == {"constants/levels.py": 2}


def test_no_fixed_number_of_levels():
    assert count(r"[Ll]evels? 1 ?(?:–|-|to|→) ?10\b|\b(?:8|10|eight|ten) levels\b") == LEVELS


def test_india_time_goes_with_the_time_zone_setting():
    assert count(r"Asia/Kolkata|\+05:30|\bIST\b") == INDIA_TIME



def test_golden_hour_times_are_only_in_the_standard():
    """The golden hour comes from engine_rules.golden_slots; engine v2's model keeps the standard as its default."""
    assert count(r"\A(?:19:00|0?7:00 ?PM)\Z") == {STANDARD: 7, "config.py": 1, "engine_v2/prefs/models.py": 2}


def test_tournament_start_times_are_only_in_the_standard():
    """Sunday tournaments start at 9, 10 and 11 (owner, 2026-12-16), from tournaments.sunday_slots. The day stays Sunday: the owner's rule."""
    assert count(r"\A(?:09:00|10:00|11:00|0?9:00 AM|10:00 AM|11:00 AM)\Z") == {STANDARD: 4, "config.py": 10, "engine/coach_availability_service.py": 1}

LETTERS = {
    "academy_defaults.py": 9, "config.py": 11, "constants/batch_naming.py": 12,
    "engine/baseline_service.py": 1, "outputs/monthly_matrix_excel.py": 1,   # (Excel column G)
}
NAMES = {"academy_defaults.py": 3, "config.py": 13, "constants/batch_naming.py": 5}
LEVELS = {"constants/levels.py": 1}
INDIA_TIME = {"engine/clock.py": 1, "main.py": 1, "ingestion/excel_parser.py": 1, "models/student.py": 1, "storage/database.py": 3}   # (clock.py: the standard)
