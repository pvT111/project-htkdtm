from types import SimpleNamespace
from unittest.mock import MagicMock
import pytest
from fastapi import HTTPException

from src.backend.api.main import app
from src.backend.api.schemas.auth import UserLogin, UserRegister
from src.backend.api.services.auth_service import (
    get_profile_by_id,
    hash_password,
    login_user,
    register_user,
    verify_password,
)


def _make_mock_db(select_data=None, insert_data=None):
    db = MagicMock()
    tbl = MagicMock()
    tbl.select.return_value.eq.return_value.limit.return_value.execute.return_value = SimpleNamespace(
        data=select_data if select_data is not None else []
    )
    tbl.insert.return_value.execute.return_value = SimpleNamespace(
        data=insert_data if insert_data is not None else []
    )
    db.table.return_value = tbl
    return db


def test_hash_and_verify_password_success():
    hashed_1 = hash_password("Secret@123")
    hashed_2 = hash_password("Secret@123")

    assert "$" in hashed_1
    assert hashed_1 != hashed_2  # Mỗi lần băm có salt ngẫu nhiên khác nhau
    assert verify_password("Secret@123", hashed_1) is True
    assert verify_password("WrongPassword", hashed_1) is False
    assert verify_password("Secret@123", "invalid_hash_format") is False


def test_register_user_success():
    created_row = {
        "user_id": "11111111-1111-1111-1111-111111111111",
        "email": "student@tlu.edu.vn",
        "full_name": "Sinh viên TLU",
        "role": "user",
        "created_at": "2026-11-29T00:00:00+00:00",
    }
    db = _make_mock_db(select_data=[], insert_data=[created_row])

    res = register_user(
        db=db,
        payload=UserRegister(
            email="  STUDENT@TLU.EDU.VN ",
            full_name=" Sinh viên TLU ",
            password="Password123",
        ),
    )

    assert res.token_type == "bearer"
    assert len(res.access_token) > 20
    assert res.user.email == "student@tlu.edu.vn"
    assert res.user.role == "user"


def test_register_user_duplicate_email_raises_409():
    db = _make_mock_db(select_data=[{"user_id": "existing-id"}])

    with pytest.raises(HTTPException) as exc_info:
        register_user(
            db=db,
            payload=UserRegister(
                email="dup@tlu.edu.vn",
                full_name="Người dùng trùng",
                password="Password123",
            ),
        )

    assert exc_info.value.status_code == 409


def test_login_user_success_and_invalid_credentials():
    stored_hash = hash_password("Admin@123")
    user_row = {
        "user_id": "22222222-2222-2222-2222-222222222222",
        "email": "admin@smartrent.vn",
        "full_name": "Admin SmartRent",
        "password_hash": stored_hash,
        "role": "admin",
        "created_at": "2026-11-29T00:00:00+00:00",
    }
    db = _make_mock_db(select_data=[user_row])

    res = login_user(db=db, payload=UserLogin(email="ADMIN@SMARTRENT.VN", password="Admin@123"))
    assert res.user.role == "admin"
    assert res.user.email == "admin@smartrent.vn"
    assert len(res.access_token) > 20

    # Sai mật khẩu -> 401
    with pytest.raises(HTTPException) as wrong_pwd:
        login_user(db=db, payload=UserLogin(email="admin@smartrent.vn", password="WrongPassword"))
    assert wrong_pwd.value.status_code == 401

    # Email không tồn tại -> 401
    empty_db = _make_mock_db(select_data=[])
    with pytest.raises(HTTPException) as not_found:
        login_user(db=empty_db, payload=UserLogin(email="ghost@smartrent.vn", password="Admin@123"))
    assert not_found.value.status_code == 401


def test_get_profile_by_id_found_and_not_found():
    row = {
        "user_id": "33333333-3333-3333-3333-333333333333",
        "email": "user@smartrent.vn",
        "full_name": "Người thuê nhà",
        "role": "user",
        "created_at": "2026-11-29T00:00:00+00:00",
    }
    db = _make_mock_db(select_data=[row])
    profile = get_profile_by_id(db=db, user_id=row["user_id"])
    assert profile.email == "user@smartrent.vn"
    assert profile.role == "user"

    empty_db = _make_mock_db(select_data=[])
    with pytest.raises(HTTPException) as exc_info:
        get_profile_by_id(db=empty_db, user_id="non-existent")
    assert exc_info.value.status_code == 404


def test_auth_routes_registered():
    paths = set(app.openapi()["paths"].keys())
    assert "/api/auth/register" in paths
    assert "/api/auth/login" in paths
    assert "/api/auth/me" in paths
