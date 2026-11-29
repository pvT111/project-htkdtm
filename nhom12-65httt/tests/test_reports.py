from types import SimpleNamespace
from unittest.mock import MagicMock
import pytest
from fastapi import HTTPException

from src.backend.api.main import app
from src.backend.api.schemas.report import ReportCreate, ReportUpdateStatus
from src.backend.api.services.report_service import (
    create_report,
    list_reports,
    update_report_status,
)

VALID_FACT_ID = "11111111-1111-1111-1111-111111111111"


def test_create_report_success():
    db = MagicMock()
    fact_tbl = MagicMock()
    fact_tbl.select.return_value.eq.return_value.limit.return_value.execute.return_value = SimpleNamespace(
        data=[{"fact_id": VALID_FACT_ID}]
    )

    report_tbl = MagicMock()
    report_tbl.insert.return_value.execute.return_value = SimpleNamespace(
        data=[
            {
                "report_id": 101,
                "fact_id": VALID_FACT_ID,
                "reporter_session_id": "sess-001",
                "reason": "Tin mồi giá ảo",
                "description": "Gọi đến báo giá khác hẳn trên tin đăng",
                "status": "pending",
                "created_at": "2026-11-29T05:00:00+00:00",
            }
        ]
    )

    db.table.side_effect = lambda name: fact_tbl if name == "fact_rental_listings" else report_tbl

    dto = create_report(
        db=db,
        payload=ReportCreate(
            fact_id=VALID_FACT_ID,
            reporter_session_id="sess-001",
            reason="Tin mồi giá ảo",
            description="Gọi đến báo giá khác hẳn trên tin đăng",
        ),
    )

    assert dto.report_id == 101
    assert dto.fact_id == VALID_FACT_ID
    assert dto.status == "pending"
    assert dto.reason == "Tin mồi giá ảo"


def test_create_report_listing_not_found_raises_404():
    db = MagicMock()
    fact_tbl = MagicMock()
    fact_tbl.select.return_value.eq.return_value.limit.return_value.execute.return_value = SimpleNamespace(data=[])
    db.table.return_value = fact_tbl

    with pytest.raises(HTTPException) as exc_info:
        create_report(
            db=db,
            payload=ReportCreate(fact_id=VALID_FACT_ID, reason="Tin đã cho thuê"),
        )
    assert exc_info.value.status_code == 404


def test_create_report_invalid_uuid_raises_http_error():
    db = MagicMock()
    with pytest.raises(HTTPException) as exc_info:
        create_report(
            db=db,
            payload=ReportCreate(fact_id="not-a-valid-uuid", reason="Lý do báo cáo"),
        )
    assert exc_info.value.status_code in (400, 422)


def test_list_reports_with_and_without_status_filter():
    rows = [
        {
            "report_id": 1,
            "fact_id": VALID_FACT_ID,
            "reporter_session_id": "sess-1",
            "reason": "Giá sai thực tế",
            "description": "Chênh 1 triệu",
            "status": "pending",
            "created_at": "2026-11-29T06:00:00+00:00",
            "reviewed_at": None,
            "fact_rental_listings": {
                "title": "Phòng trọ Đống Đa 25m2",
                "original_url": "https://example.com/1",
            },
        }
    ]
    db = MagicMock()
    tbl = MagicMock()
    order_chain = tbl.select.return_value.order.return_value
    order_chain.execute.return_value = SimpleNamespace(data=rows)
    order_chain.eq.return_value.execute.return_value = SimpleNamespace(data=rows)
    db.table.return_value = tbl

    all_reports = list_reports(db=db)
    assert len(all_reports) == 1
    assert all_reports[0].listing_title == "Phòng trọ Đống Đa 25m2"
    assert all_reports[0].listing_url == "https://example.com/1"

    filtered = list_reports(db=db, status_filter="pending")
    assert len(filtered) == 1
    order_chain.eq.assert_called_once_with("status", "pending")


def test_update_report_status_resolved_and_deactivate_listing():
    db = MagicMock()
    report_tbl = MagicMock()
    fact_tbl = MagicMock()

    report_tbl.select.return_value.eq.return_value.limit.return_value.execute.return_value = SimpleNamespace(
        data=[{"report_id": 5, "fact_id": VALID_FACT_ID, "status": "pending"}]
    )
    report_tbl.update.return_value.eq.return_value.execute.return_value = SimpleNamespace(
        data=[
            {
                "report_id": 5,
                "fact_id": VALID_FACT_ID,
                "reporter_session_id": "sess-5",
                "reason": "Tin lừa đảo",
                "description": "Yêu cầu cọc trước khi xem phòng",
                "status": "resolved",
                "created_at": "2026-11-29T04:00:00+00:00",
                "reviewed_at": "2026-11-29T07:00:00+00:00",
            }
        ]
    )
    fact_tbl.update.return_value.eq.return_value.execute.return_value = SimpleNamespace(data=[{}])

    db.table.side_effect = lambda name: report_tbl if name == "listing_reports" else fact_tbl

    dto = update_report_status(
        db=db,
        report_id=5,
        payload=ReportUpdateStatus(status="resolved", deactivate_listing=True),
    )

    assert dto.status == "resolved"
    assert dto.reviewed_at is not None
    # Xác nhận đã ẩn tin vi phạm trong fact_rental_listings
    fact_tbl.update.assert_called_once()
    update_arg = fact_tbl.update.call_args[0][0]
    assert update_arg["is_active"] is False
    assert update_arg["room_status"] == "het_han"


def test_update_report_status_not_found_raises_404():
    db = MagicMock()
    report_tbl = MagicMock()
    report_tbl.select.return_value.eq.return_value.limit.return_value.execute.return_value = SimpleNamespace(data=[])
    db.table.return_value = report_tbl

    with pytest.raises(HTTPException) as exc_info:
        update_report_status(
            db=db,
            report_id=999,
            payload=ReportUpdateStatus(status="dismissed", deactivate_listing=False),
        )
    assert exc_info.value.status_code == 404


def test_report_routes_registered():
    paths = set(app.openapi()["paths"].keys())
    assert "/api/reports" in paths
    assert "/api/admin/reports" in paths
    assert "/api/admin/reports/{report_id}" in paths
