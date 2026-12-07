"""
Excel uploads: a workbook that unpacks to far more than any real sheet (a "zip bomb") is refused before it is opened
(security sweep 2026-12-05). The real sample workbook still passes.
"""
import io
import zipfile

import pytest
from fastapi import HTTPException

from app.security import MAX_XLSX_UNPACKED_BYTES, check_xlsx_unpacked_size


def _zip(parts):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in parts:
            z.writestr(name, data)
    return buf.getvalue()


def test_the_sample_workbook_passes():
    with open("sample_data/template.xlsx", "rb") as f:
        check_xlsx_unpacked_size(f.read())


def test_a_highly_compressed_part_is_refused():
    bomb = _zip([("xl/worksheets/sheet1.xml", b"0" * (20 * 1024 * 1024))])  # 20 MB of zeros → a few KB
    assert len(bomb) < 200 * 1024
    with pytest.raises(HTTPException) as e:
        check_xlsx_unpacked_size(bomb)
    assert e.value.status_code == 400


def test_too_many_parts_or_too_much_in_total_is_refused():
    many = _zip([(f"xl/p{i}.xml", b"x") for i in range(2100)])
    with pytest.raises(HTTPException):
        check_xlsx_unpacked_size(many)
    assert MAX_XLSX_UNPACKED_BYTES >= 100 * 1024 * 1024, "real workbooks stay far below the limit"


def test_a_damaged_zip_is_refused():
    with pytest.raises(HTTPException):
        check_xlsx_unpacked_size(b"PK\x03\x04" + b"not really a zip")
