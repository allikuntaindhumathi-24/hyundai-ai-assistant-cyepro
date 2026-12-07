"""Tests for Argon2 password hashing, JWT validation, auth routes, and token revocation."""

from datetime import timedelta
import uuid

from fastapi.testclient import TestClient
import jwt
import pytest

from app.core.config import get_settings
from app.core.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from app.models.user import User
from sqlalchemy import select
from sqlalchemy.orm import Session


def test_argon2_password_hashing_and_verification() -> None:
    raw = "HyundaiStrongPass123!"
    hashed = hash_password(raw)
    assert hashed != raw
    assert hashed.startswith("$argon2id$")
    assert verify_password(raw, hashed) is True
    assert verify_password("WrongPassword", hashed) is False
    assert verify_password(raw, "not-a-valid-hash") is False


def test_jwt_creation_validation_and_rejection() -> None:
    uid = uuid.uuid4()
    token, jti, _ = create_access_token(uid)
    decoded = decode_access_token(token)
    assert decoded.user_id == uid
    assert decoded.jti == jti

    # Tampered signature rejected
    tampered = token[:-4] + ("aaaa" if not token.endswith("aaaa") else "bbbb")
    with pytest.raises(ValueError):
        decode_access_token(tampered)

    # Expired token rejected
    expired_token, _, _ = create_access_token(uid, expires_delta=timedelta(seconds=-5))
    with pytest.raises(ValueError):
        decode_access_token(expired_token)

    # Wrong token type rejected
    settings = get_settings()
    wrong_type = jwt.encode(
        {
            "sub": str(uid),
            "jti": "abc",
            "type": "refresh",
            "exp": 9999999999,
        },
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )
    with pytest.raises(ValueError, match="Invalid token type"):
        decode_access_token(wrong_type)


def test_register_login_me_and_duplicate_conflict(client: TestClient) -> None:
    reg_res = client.post(
        "/api/auth/register",
        json={
            "email": "  Driver.One@Example.COM ",
            "full_name": "Driver One",
            "password": "Password123!",
        },
    )
    assert reg_res.status_code == 201
    reg_data = reg_res.json()
    assert reg_data["token_type"] == "bearer"
    assert reg_data["access_token"]
    assert reg_data["user"]["email"] == "driver.one@example.com"
    assert reg_data["user"]["role"] == "user"
    assert "password_hash" not in reg_data["user"]

    # Duplicate email returns 409
    dup_res = client.post(
        "/api/auth/register",
        json={
            "email": "driver.one@example.com",
            "full_name": "Duplicate",
            "password": "Password123!",
        },
    )
    assert dup_res.status_code == 409

    # Login succeeds with normalized email
    login_res = client.post(
        "/api/auth/login",
        json={"email": "DRIVER.ONE@example.com", "password": "Password123!"},
    )
    assert login_res.status_code == 200
    token = login_res.json()["access_token"]

    # Protected /api/auth/me returns profile
    me_res = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert me_res.status_code == 200
    assert me_res.json()["email"] == "driver.one@example.com"


def test_invalid_credentials_and_missing_auth(client: TestClient) -> None:
    client.post(
        "/api/auth/register",
        json={
            "email": "valid@example.com",
            "full_name": "Valid User",
            "password": "Password123!",
        },
    )

    bad_pw = client.post(
        "/api/auth/login",
        json={"email": "valid@example.com", "password": "WrongPassword!"},
    )
    assert bad_pw.status_code == 401

    unknown = client.post(
        "/api/auth/login",
        json={"email": "nobody@example.com", "password": "Password123!"},
    )
    assert unknown.status_code == 401

    # Unauthenticated protected route fails with 401
    assert client.get("/api/auth/me").status_code == 401
    assert (
        client.get(
            "/api/auth/me",
            headers={"Authorization": "Bearer invalid.jwt.token"},
        ).status_code
        == 401
    )


def test_logout_revokes_token_on_subsequent_requests(client: TestClient) -> None:
    reg = client.post(
        "/api/auth/register",
        json={
            "email": "logout.user@example.com",
            "full_name": "Logout User",
            "password": "Password123!",
        },
    )
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    assert client.get("/api/auth/me", headers=headers).status_code == 200

    logout_res = client.post("/api/auth/logout", headers=headers)
    assert logout_res.status_code == 200
    assert logout_res.json()["message"] == "Successfully logged out."

    # Revoked token is rejected on subsequent calls
    reused = client.get("/api/auth/me", headers=headers)
    assert reused.status_code == 401
    assert "revoked" in reused.json()["detail"].lower()


def test_inactive_user_blocked_on_login_and_me(
    client: TestClient, db_session: Session
) -> None:
    reg = client.post(
        "/api/auth/register",
        json={
            "email": "inactive@example.com",
            "full_name": "Inactive User",
            "password": "Password123!",
        },
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]

    user = db_session.scalar(select(User).where(User.email == "inactive@example.com"))
    assert user is not None
    user.is_active = False
    db_session.commit()

    assert (
        client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code
        == 403
    )
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "inactive@example.com", "password": "Password123!"},
        ).status_code
        == 403
    )
