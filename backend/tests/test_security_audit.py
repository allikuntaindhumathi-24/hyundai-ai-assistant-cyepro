"""Phase 9 security audit regression tests."""

from datetime import timedelta
from pathlib import Path
import uuid

from fastapi import HTTPException
from fastapi.testclient import TestClient
import pymupdf as fitz
import pytest

from app.core.config import DEV_FALLBACK_JWT_SECRET, Settings, get_settings
from app.core.security import create_access_token
from app.main import app
from app.services.storage import resolve_stored_path, validate_and_sanitize_filename


def _register_and_headers(client: TestClient, email: str, name: str) -> tuple[str, dict[str, str]]:
    res = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": name, "password": "StrongPassword123!"},
    )
    assert res.status_code == 201
    data = res.json()
    return data["user"]["id"], {"Authorization": f"Bearer {data['access_token']}"}


def _build_pdf_bytes(text: str) -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), text)
    raw = doc.tobytes()
    doc.close()
    return raw


def test_production_requires_non_default_strong_jwt_secret() -> None:
    with pytest.raises(ValueError, match="JWT_SECRET_KEY"):
        Settings(app_env="production", jwt_secret_key=DEV_FALLBACK_JWT_SECRET)

    with pytest.raises(ValueError, match="JWT_SECRET_KEY"):
        Settings(app_env="production", jwt_secret_key="too-short-secret")

    prod_settings = Settings(
        app_env="production",
        jwt_secret_key="a-unique-independent-64-char-production-secret-key-0123456789ab",
    )
    assert prod_settings.app_env == "production"


def test_expired_jwt_rejected_by_protected_endpoints(client: TestClient) -> None:
    user_id, _ = _register_and_headers(client, "exp@example.com", "Expired User")
    expired_token, _, _ = create_access_token(
        uuid.UUID(user_id),
        expires_delta=timedelta(seconds=-10),
    )
    expired_headers = {"Authorization": f"Bearer {expired_token}"}

    assert client.get("/api/auth/me", headers=expired_headers).status_code == 401
    assert client.get("/api/documents", headers=expired_headers).status_code == 401
    assert client.get("/api/chat/sessions", headers=expired_headers).status_code == 401


def test_path_traversal_and_unsafe_filenames_rejected(tmp_path: Path) -> None:
    unsafe_names = [
        "../secret.pdf",
        "..\\secret.pdf",
        "subdir/brochure.pdf",
        "C:driveprefix.pdf",
        "brochure.pdf:ads_stream",
        "not_a_pdf.txt",
        "",
        None,
    ]
    for bad_name in unsafe_names:
        with pytest.raises(HTTPException) as exc_info:
            validate_and_sanitize_filename(bad_name)
        assert exc_info.value.status_code == 400

    with pytest.raises(HTTPException) as path_exc:
        resolve_stored_path(tmp_path, "../escaped.pdf")
    assert path_exc.value.status_code == 400


def test_security_headers_cors_and_no_secret_or_path_leakage(
    client: TestClient,
    tmp_path: Path,
) -> None:
    test_settings = Settings(
        file_storage_path=tmp_path / "uploads",
        chroma_db_dir=tmp_path / "chroma_db",
        chroma_collection_name=f"sec_{uuid.uuid4().hex[:8]}",
        gemini_api_key="super-secret-gemini-token-value",
        jwt_secret_key="super-secret-jwt-signing-value-0123456789abcdef",
    )
    app.dependency_overrides[get_settings] = lambda: test_settings
    try:
        health = client.get("/health")
        assert health.status_code == 200
        assert health.headers.get("X-Content-Type-Options") == "nosniff"
        assert health.headers.get("X-Frame-Options") == "DENY"
        assert health.headers.get("Referrer-Policy") == "strict-origin-when-cross-origin"
        assert "super-secret-gemini-token-value" not in health.text
        assert "super-secret-jwt-signing-value" not in health.text
        assert str(tmp_path) not in health.text

        # CORS allows configured local origin and rejects unapproved origin
        allowed_preflight = client.options(
            "/api/auth/login",
            headers={
                "Origin": "http://localhost:5173",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "Authorization,Content-Type",
            },
        )
        assert allowed_preflight.headers.get("access-control-allow-origin") == "http://localhost:5173"

        blocked_preflight = client.options(
            "/api/auth/login",
            headers={
                "Origin": "https://evil.example.com",
                "Access-Control-Request-Method": "POST",
            },
        )
        assert "access-control-allow-origin" not in blocked_preflight.headers

        # Upload & inspect metadata: never exposes local disk paths or password hashes
        _, headers = _register_and_headers(client, "secupload@example.com", "Sec Upload")
        me_res = client.get("/api/auth/me", headers=headers)
        assert me_res.status_code == 200
        assert "password_hash" not in me_res.json()
        assert me_res.json()["role"] == "user"

        pdf_bytes = _build_pdf_bytes("Hyundai i20 features 6 airbags and digital cluster.")
        upload_res = client.post(
            "/api/documents/upload",
            data={"vehicle_model": "i20"},
            files={"file": ("i20_sec.pdf", pdf_bytes, "application/pdf")},
            headers=headers,
        )
        assert upload_res.status_code == 201
        assert str(tmp_path) not in upload_res.text
        assert "storage_relative_path" not in upload_res.json()
    finally:
        app.dependency_overrides.pop(get_settings, None)
