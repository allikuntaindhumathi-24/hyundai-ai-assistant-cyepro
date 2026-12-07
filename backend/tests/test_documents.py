"""Comprehensive tests for Phase 5 PDF upload, validation, PyMuPDF extraction, ownership, and central read-only access."""

from pathlib import Path
import uuid

from fastapi.testclient import TestClient
import pymupdf as fitz
import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.main import app
from app.models.document import Document, DocumentPage, DocumentStatus, DocumentVisibility
from app.services.central_loader import load_central_brochure_file
from app.services.vector_store import _cached_persistent_client


def _build_pdf_bytes(pages: list[str], *, title: str | None = None) -> bytes:
    """Create a valid multi-page PDF in memory using PyMuPDF."""
    doc = fitz.open()
    if title:
        doc.set_metadata({"title": title, "author": "Hyundai Test Suite"})
    for text in pages:
        page = doc.new_page()
        if text:
            page.insert_text((72, 72), text)
    data = doc.tobytes()
    doc.close()
    return data


def _register_and_get_headers(client: TestClient, email: str, name: str) -> tuple[str, dict[str, str]]:
    res = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": name, "password": "Password123!"},
    )
    assert res.status_code == 201
    payload = res.json()
    return payload["user"]["id"], {"Authorization": f"Bearer {payload['access_token']}"}


@pytest.fixture()
def temp_storage_settings(tmp_path: Path) -> Settings:
    """Isolate FILE_STORAGE_PATH per test so local disk never retains test files."""
    test_settings = Settings(
        file_storage_path=tmp_path / "uploads",
        chroma_db_dir=tmp_path / "chroma_db",
        max_upload_size_mb=1,
    )
    app.dependency_overrides[get_settings] = lambda: test_settings
    try:
        yield test_settings
    finally:
        app.dependency_overrides.pop(get_settings, None)
        _cached_persistent_client.cache_clear()


def test_pdf_validation_and_file_size_limits(
    client: TestClient,
    temp_storage_settings: Settings,
) -> None:
    _, headers = _register_and_get_headers(client, "val@example.com", "Validator")

    # Non-PDF extension rejected
    res_ext = client.post(
        "/api/documents/upload",
        headers=headers,
        data={"vehicle_model": "Creta"},
        files={"file": ("notes.txt", b"%PDF-1.4 hello", "application/pdf")},
    )
    assert res_ext.status_code == 400

    # Path traversal filename rejected
    res_path = client.post(
        "/api/documents/upload",
        headers=headers,
        data={"vehicle_model": "Creta"},
        files={"file": ("../evil.pdf", b"%PDF-1.4 hello", "application/pdf")},
    )
    assert res_path.status_code == 400

    # Wrong MIME type rejected
    res_mime = client.post(
        "/api/documents/upload",
        headers=headers,
        data={"vehicle_model": "Creta"},
        files={"file": ("brochure.pdf", b"%PDF-1.4 hello", "text/plain")},
    )
    assert res_mime.status_code == 400

    # Invalid magic header rejected
    res_magic = client.post(
        "/api/documents/upload",
        headers=headers,
        data={"vehicle_model": "Creta"},
        files={"file": ("fake.pdf", b"NOTAPDFcontent", "application/pdf")},
    )
    assert res_magic.status_code == 400

    # Empty 0-byte PDF rejected
    res_empty = client.post(
        "/api/documents/upload",
        headers=headers,
        data={"vehicle_model": "Creta"},
        files={"file": ("empty.pdf", b"", "application/pdf")},
    )
    assert res_empty.status_code == 400

    # Exceeding max_upload_size_mb (1 MB in test fixture) returns 413
    oversized = b"%PDF-" + (b"0" * (temp_storage_settings.max_upload_size_bytes + 1024))
    res_big = client.post(
        "/api/documents/upload",
        headers=headers,
        data={"vehicle_model": "Creta"},
        files={"file": ("huge.pdf", oversized, "application/pdf")},
    )
    assert res_big.status_code == 413


def test_successful_upload_extraction_metadata_and_storage_isolation(
    client: TestClient,
    db_session: Session,
    temp_storage_settings: Settings,
) -> None:
    user_id, headers = _register_and_get_headers(client, "uploader@example.com", "Uploader")
    pdf_bytes = _build_pdf_bytes(
        [
            "Hyundai Creta Page 1: 1.5L Turbo GDi Petrol engine specs.",
            "Hyundai Creta Page 2: 6 airbags and Level 2 ADAS SmartSense.",
        ],
        title="2025 Hyundai Creta Brochure",
    )

    upload_res = client.post(
        "/api/documents/upload",
        headers=headers,
        data={"vehicle_model": "Creta"},
        files={"file": ("creta_brochure.pdf", pdf_bytes, "application/pdf")},
    )
    assert upload_res.status_code == 201
    created = upload_res.json()
    doc_id = created["id"]

    # Local filesystem paths and internal stored filenames must never be exposed
    assert "storage_relative_path" not in created
    assert "stored_filename" not in created
    assert "user_id" not in created
    assert created["original_filename"] == "creta_brochure.pdf"
    assert created["visibility"] == "private"

    # Background task completed inside TestClient; verify via GET /api/documents/{id}
    detail_res = client.get(f"/api/documents/{doc_id}", headers=headers)
    assert detail_res.status_code == 200
    detail = detail_res.json()
    assert detail["status"] == "Completed"
    assert detail["page_count"] == 2
    assert detail["pdf_metadata"]["title"] == "2025 Hyundai Creta Brochure"
    assert detail["error_message"] is None

    # Verify stored under user_id subfolder
    user_dir = temp_storage_settings.file_storage_path / user_id
    stored_files = list(user_dir.glob("*.pdf"))
    assert len(stored_files) == 1

    # Verify page-level extracted text preserved with 1-based page numbers
    pages = list(
        db_session.scalars(
            select(DocumentPage)
            .where(DocumentPage.document_id == uuid.UUID(doc_id))
            .order_by(DocumentPage.page_number.asc())
        ).all()
    )
    assert len(pages) == 2
    assert pages[0].page_number == 1
    assert "1.5L Turbo GDi" in pages[0].text_content
    assert pages[1].page_number == 2
    assert "Level 2 ADAS" in pages[1].text_content


def test_corrupted_and_blank_pdf_marked_failed_and_retry_works(
    client: TestClient,
    db_session: Session,
    temp_storage_settings: Settings,
) -> None:
    _, headers = _register_and_get_headers(client, "retry@example.com", "Retry User")

    # Corrupted PDF (%PDF- prefix with invalid body)
    corrupted_res = client.post(
        "/api/documents/upload",
        headers=headers,
        data={"vehicle_model": "Alcazar"},
        files={"file": ("corrupted.pdf", b"%PDF-1.7\ngarbage-not-a-valid-xref", "application/pdf")},
    )
    assert corrupted_res.status_code == 201
    corrupted_id = corrupted_res.json()["id"]

    status_res = client.get(f"/api/documents/{corrupted_id}", headers=headers)
    assert status_res.status_code == 200
    assert status_res.json()["status"] == "Failed"
    assert status_res.json()["error_message"]
    assert str(temp_storage_settings.file_storage_path) not in status_res.json()["error_message"]

    # Image-only / zero-text PDF also transitions to Failed (never silently Completed)
    blank_pdf = _build_pdf_bytes([""])
    blank_res = client.post(
        "/api/documents/upload",
        headers=headers,
        data={"vehicle_model": "i20"},
        files={"file": ("scanned.pdf", blank_pdf, "application/pdf")},
    )
    assert blank_res.status_code == 201
    blank_id = blank_res.json()["id"]
    blank_detail = client.get(f"/api/documents/{blank_id}", headers=headers).json()
    assert blank_detail["status"] == "Failed"
    assert "selectable text" in blank_detail["error_message"].lower()

    # Replace corrupted file on disk with valid PDF and retry
    doc_row = db_session.scalar(select(Document).where(Document.id == uuid.UUID(corrupted_id)))
    assert doc_row is not None
    stored_path = temp_storage_settings.file_storage_path / doc_row.storage_relative_path
    stored_path.write_bytes(_build_pdf_bytes(["Alcazar 6-seater captain seats."]))

    retry_res = client.post(f"/api/documents/{corrupted_id}/retry", headers=headers)
    assert retry_res.status_code == 200

    after_retry = client.get(f"/api/documents/{corrupted_id}", headers=headers).json()
    assert after_retry["status"] == "Completed"
    assert after_retry["page_count"] == 1
    assert after_retry["error_message"] is None


def test_cross_user_isolation_download_and_private_deletion(
    client: TestClient,
    db_session: Session,
    temp_storage_settings: Settings,
) -> None:
    user_a_id, headers_a = _register_and_get_headers(client, "alice@example.com", "Alice")
    _, headers_b = _register_and_get_headers(client, "bob@example.com", "Bob")

    pdf_a = _build_pdf_bytes(["Private Alice Hyundai Verna notes."])
    upload_a = client.post(
        "/api/documents/upload",
        headers=headers_a,
        data={"vehicle_model": "Verna"},
        files={"file": ("alice_verna.pdf", pdf_a, "application/pdf")},
    )
    assert upload_a.status_code == 201
    doc_a_id = upload_a.json()["id"]

    # Listing only shows owner's documents
    list_a = client.get("/api/documents", headers=headers_a).json()
    list_b = client.get("/api/documents", headers=headers_b).json()
    assert list_a["total"] == 1
    assert list_b["total"] == 0

    # Owner can download valid PDF
    dl_a = client.get(f"/api/documents/{doc_a_id}/download", headers=headers_a)
    assert dl_a.status_code == 200
    assert dl_a.headers["content-type"] == "application/pdf"
    assert dl_a.content.startswith(b"%PDF-")

    # User B cannot inspect, download, retry, or delete User A's document
    assert client.get(f"/api/documents/{doc_a_id}", headers=headers_b).status_code == 404
    assert client.get(f"/api/documents/{doc_a_id}/download", headers=headers_b).status_code == 404
    assert client.post(f"/api/documents/{doc_a_id}/retry", headers=headers_b).status_code == 404
    assert client.delete(f"/api/documents/{doc_a_id}", headers=headers_b).status_code == 404

    # Unauthenticated access rejected
    assert client.get("/api/documents").status_code == 401
    assert client.get(f"/api/documents/{doc_a_id}/download").status_code == 401

    # Owner deletes private PDF -> removes DB row, document_pages, and disk file
    del_res = client.delete(f"/api/documents/{doc_a_id}", headers=headers_a)
    assert del_res.status_code == 200
    assert del_res.json()["document_id"] == doc_a_id
    assert client.get(f"/api/documents/{doc_a_id}", headers=headers_a).status_code == 404
    assert list((temp_storage_settings.file_storage_path / user_a_id).glob("*.pdf")) == []
    assert db_session.scalar(select(DocumentPage)) is None


def test_central_brochures_readonly_for_all_users(
    client: TestClient,
    db_session: Session,
    temp_storage_settings: Settings,
    tmp_path: Path,
) -> None:
    _, headers_a = _register_and_get_headers(client, "reader1@example.com", "Reader 1")
    _, headers_b = _register_and_get_headers(client, "reader2@example.com", "Reader 2")

    source_pdf = tmp_path / "official_alcazar.pdf"
    source_pdf.write_bytes(
        _build_pdf_bytes(
            ["Hyundai Alcazar official page 1.", "Hyundai Alcazar official page 2."],
            title="Official Alcazar Brochure",
        )
    )

    central_doc = load_central_brochure_file(
        pdf_path=source_pdf,
        vehicle_model="Alcazar",
        db=db_session,
        settings=temp_storage_settings,
    )
    assert central_doc.visibility == DocumentVisibility.GLOBAL
    assert central_doc.status == DocumentStatus.COMPLETED
    assert central_doc.user_id is None
    assert central_doc.page_count == 2

    # Both users see it in /api/documents/central (and NOT in private /api/documents)
    for hdrs in (headers_a, headers_b):
        central_list = client.get("/api/documents/central", headers=hdrs)
        assert central_list.status_code == 200
        assert central_list.json()["total"] == 1
        assert central_list.json()["items"][0]["visibility"] == "global"

        private_list = client.get("/api/documents", headers=hdrs)
        assert private_list.json()["total"] == 0

        # Readable and downloadable
        assert client.get(f"/api/documents/{central_doc.id}", headers=hdrs).status_code == 200
        dl = client.get(f"/api/documents/{central_doc.id}/download", headers=hdrs)
        assert dl.status_code == 200
        assert dl.content.startswith(b"%PDF-")

        # Read-only enforcement: retry and delete are forbidden (403)
        assert client.post(f"/api/documents/{central_doc.id}/retry", headers=hdrs).status_code == 403
        assert client.delete(f"/api/documents/{central_doc.id}", headers=hdrs).status_code == 403
