"""Real SentenceTransformer (all-MiniLM-L6-v2) and ChromaDB PersistentClient tests."""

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
from app.models.user import User
from app.core.security import hash_password
from app.services.central_loader import load_central_brochure_file
from app.services.chunker import chunk_document_pages, split_text_with_overlap
from app.services.document_processing import extract_and_persist_document
from app.services.embeddings import (
    EmbeddingGenerationError,
    embed_query,
    embed_texts,
)
from app.services.vector_store import (
    _cached_persistent_client,
    get_document_chunk_ids,
    query_accessible_chunks,
    upsert_document_chunks,
)


def _build_pdf_bytes(pages: list[str]) -> bytes:
    doc = fitz.open()
    for text in pages:
        page = doc.new_page()
        page.insert_text((72, 72), text)
    data = doc.tobytes()
    doc.close()
    return data


def _register_and_headers(client: TestClient, email: str, name: str) -> tuple[str, dict[str, str]]:
    res = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": name, "password": "Password123!"},
    )
    assert res.status_code == 201
    payload = res.json()
    return payload["user"]["id"], {"Authorization": f"Bearer {payload['access_token']}"}


@pytest.fixture()
def isolated_phase6_settings(tmp_path: Path) -> Settings:
    """Provide isolated upload & ChromaDB directories per test."""
    test_settings = Settings(
        file_storage_path=tmp_path / "uploads",
        chroma_db_dir=tmp_path / "chroma_db",
        chroma_collection_name=f"test_col_{uuid.uuid4().hex[:8]}",
        chunk_size_tokens=20,
        chunk_overlap_tokens=5,
    )
    app.dependency_overrides[get_settings] = lambda: test_settings
    try:
        yield test_settings
    finally:
        app.dependency_overrides.pop(get_settings, None)
        _cached_persistent_client.cache_clear()


def test_chunk_overlap_and_page_number_preservation(db_session: Session) -> None:
    user = User(
        email="chunker@example.com",
        full_name="Chunker User",
        password_hash=hash_password("Password123!"),
    )
    db_session.add(user)
    db_session.flush()

    doc = Document(
        user_id=user.id,
        original_filename="alcazar.pdf",
        stored_filename="uuid-alcazar.pdf",
        storage_relative_path=f"{user.id}/uuid-alcazar.pdf",
        mime_type="application/pdf",
        file_size_bytes=4096,
        vehicle_model="Alcazar",
        visibility=DocumentVisibility.PRIVATE,
        status=DocumentStatus.PROCESSING,
    )
    db_session.add(doc)
    db_session.flush()

    page1_words = " ".join(f"p1w{i}" for i in range(30))
    page2_words = " ".join(f"p2w{i}" for i in range(12))
    p1 = DocumentPage(
        document_id=doc.id,
        page_number=1,
        text_content=page1_words,
        char_count=len(page1_words),
    )
    p2 = DocumentPage(
        document_id=doc.id,
        page_number=2,
        text_content=page2_words,
        char_count=len(page2_words),
    )
    db_session.add_all([p1, p2])
    db_session.commit()

    windows = split_text_with_overlap(page1_words, chunk_size_tokens=20, overlap_tokens=5)
    assert len(windows) == 2
    assert windows[0][0].split()[-5:] == windows[1][0].split()[:5]

    chunks = chunk_document_pages(
        document=doc,
        pages=[p1, p2],
        chunk_size_tokens=20,
        chunk_overlap_tokens=5,
    )
    assert len(chunks) == 3
    assert chunks[0].page_number == 1
    assert chunks[1].page_number == 1
    assert chunks[2].page_number == 2
    assert [c.chunk_index for c in chunks] == [0, 1, 2]
    assert chunks[0].chunk_id == f"{doc.id}_p1_c0"
    assert chunks[2].chunk_id == f"{doc.id}_p2_c2"
    assert all(c.user_id == str(user.id) and c.filename == "alcazar.pdf" for c in chunks)


def test_real_minilm_embedding_dimensions_and_error_handling() -> None:
    vectors = embed_texts(
        [
            "Hyundai Creta features 6 airbags and panoramic sunroof.",
            "Hyundai Alcazar offers 6 and 7 seater configurations.",
        ]
    )
    assert len(vectors) == 2
    assert len(vectors[0]) == 384
    assert len(vectors[1]) == 384

    q_vec = embed_query("Does Creta have 6 airbags?")
    assert len(q_vec) == 384

    with pytest.raises(EmbeddingGenerationError):
        embed_texts(["   "])

    with pytest.raises(EmbeddingGenerationError):
        embed_query("   ")

    with pytest.raises(EmbeddingGenerationError):
        embed_texts(["valid text"], model_name="nonexistent-invalid-model-xyz-123")


def test_chromadb_persistence_idempotent_retry_and_deletion(
    client: TestClient,
    db_session: Session,
    isolated_phase6_settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _, headers = _register_and_headers(client, "persist@example.com", "Persist User")

    pdf_bytes = _build_pdf_bytes(
        [
            "Hyundai Creta 1.5L Turbo GDi petrol engine produces 160 PS.",
            "Hyundai Creta includes Level 2 ADAS SmartSense and 6 airbags.",
        ]
    )
    upload_res = client.post(
        "/api/documents/upload",
        headers=headers,
        data={"vehicle_model": "Creta"},
        files={"file": ("creta.pdf", pdf_bytes, "application/pdf")},
    )
    assert upload_res.status_code == 201
    doc_id = upload_res.json()["id"]

    detail = client.get(f"/api/documents/{doc_id}", headers=headers).json()
    assert detail["status"] == "Completed"
    assert detail["page_count"] == 2
    assert detail["chunk_count"] >= 2

    # Clear cached client to verify ChromaDB actually persisted on disk
    _cached_persistent_client.cache_clear()
    persisted_ids = get_document_chunk_ids(
        document_id=doc_id,
        chroma_dir=isolated_phase6_settings.chroma_db_dir,
        collection_name=isolated_phase6_settings.chroma_collection_name,
    )
    assert len(persisted_ids) == detail["chunk_count"]
    assert all(cid.startswith(f"{doc_id}_p") for cid in persisted_ids)

    # Duplicate indexing prevention on an already Completed document
    def _fail_if_called(*_args, **_kwargs):
        raise AssertionError("embed_texts should not run for an already Completed document")

    monkeypatch.setattr("app.services.document_processing.embed_texts", _fail_if_called)
    noop_res = extract_and_persist_document(
        document_id=uuid.UUID(doc_id),
        db=db_session,
        settings=isolated_phase6_settings,
    )
    assert noop_res.status == DocumentStatus.COMPLETED
    assert noop_res.chunk_count == len(persisted_ids)
    monkeypatch.undo()

    # Explicit retry must re-index without creating duplicate chunks
    retry_res = client.post(f"/api/documents/{doc_id}/retry", headers=headers)
    assert retry_res.status_code == 200
    after_retry_ids = get_document_chunk_ids(
        document_id=doc_id,
        chroma_dir=isolated_phase6_settings.chroma_db_dir,
        collection_name=isolated_phase6_settings.chroma_collection_name,
    )
    assert after_retry_ids == persisted_ids

    # Deletion removes all chunks from ChromaDB
    del_res = client.delete(f"/api/documents/{doc_id}", headers=headers)
    assert del_res.status_code == 200
    assert (
        get_document_chunk_ids(
            document_id=doc_id,
            chroma_dir=isolated_phase6_settings.chroma_db_dir,
            collection_name=isolated_phase6_settings.chroma_collection_name,
        )
        == []
    )


def test_cross_user_retrieval_isolation_and_central_filtering(
    client: TestClient,
    db_session: Session,
    isolated_phase6_settings: Settings,
    tmp_path: Path,
) -> None:
    user_a_id, headers_a = _register_and_headers(client, "ra@example.com", "User A")
    user_b_id, headers_b = _register_and_headers(client, "rb@example.com", "User B")

    # Seed one central brochure (global, read-only)
    central_pdf = tmp_path / "central_alcazar.pdf"
    central_pdf.write_bytes(
        _build_pdf_bytes(["Hyundai Alcazar central brochure with panoramic sunroof and 6-seater layout."])
    )
    central_doc = load_central_brochure_file(
        pdf_path=central_pdf,
        vehicle_model="Alcazar",
        db=db_session,
        settings=isolated_phase6_settings,
    )
    assert central_doc.status == DocumentStatus.COMPLETED

    # User A uploads private Verna PDF; User B uploads private i20 PDF
    res_a = client.post(
        "/api/documents/upload",
        headers=headers_a,
        data={"vehicle_model": "Verna"},
        files={
            "file": (
                "alice_verna.pdf",
                _build_pdf_bytes(["Alice confidential Verna turbo sedan specification sheet."]),
                "application/pdf",
            )
        },
    )
    res_b = client.post(
        "/api/documents/upload",
        headers=headers_b,
        data={"vehicle_model": "i20"},
        files={
            "file": (
                "bob_i20.pdf",
                _build_pdf_bytes(["Bob confidential i20 Bose audio hatchback specification sheet."]),
                "application/pdf",
            )
        },
    )
    doc_a_id = res_a.json()["id"]
    doc_b_id = res_b.json()["id"]

    q_vec = embed_query("confidential specification sheet panoramic sunroof")

    # User A sees only Central Alcazar + User A's private Verna (never User B's i20)
    hits_a = query_accessible_chunks(
        query_embedding=q_vec,
        user_id=user_a_id,
        chroma_dir=isolated_phase6_settings.chroma_db_dir,
        collection_name=isolated_phase6_settings.chroma_collection_name,
        top_k=10,
        allowed_document_ids={str(central_doc.id), doc_a_id},
    )
    doc_ids_a = {h.document_id for h in hits_a}
    assert str(central_doc.id) in doc_ids_a
    assert doc_a_id in doc_ids_a
    assert doc_b_id not in doc_ids_a
    assert all(h.visibility == "global" or h.user_id == user_a_id for h in hits_a)

    # User B sees only Central Alcazar + User B's private i20 (never User A's Verna)
    hits_b = query_accessible_chunks(
        query_embedding=q_vec,
        user_id=user_b_id,
        chroma_dir=isolated_phase6_settings.chroma_db_dir,
        collection_name=isolated_phase6_settings.chroma_collection_name,
        top_k=10,
        allowed_document_ids={str(central_doc.id), doc_b_id},
    )
    doc_ids_b = {h.document_id for h in hits_b}
    assert str(central_doc.id) in doc_ids_b
    assert doc_b_id in doc_ids_b
    assert doc_a_id not in doc_ids_b


def test_failed_indexing_cleans_partial_vectors_and_recovers_on_retry(
    client: TestClient,
    db_session: Session,
    isolated_phase6_settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _, headers = _register_and_headers(client, "failidx@example.com", "Fail Index User")

    pdf_bytes = _build_pdf_bytes(["Hyundai Venue compact SUV 1.0L Turbo GDi."])

    # Force ChromaDB upsert to fail after extraction/embedding to test rollback + vector cleanup
    def _broken_upsert(**_kwargs):
        raise RuntimeError("Simulated ChromaDB disk failure")

    monkeypatch.setattr(
        "app.services.document_processing.upsert_document_chunks",
        _broken_upsert,
    )
    upload_res = client.post(
        "/api/documents/upload",
        headers=headers,
        data={"vehicle_model": "Venue"},
        files={"file": ("venue.pdf", pdf_bytes, "application/pdf")},
    )
    assert upload_res.status_code == 201
    doc_id = upload_res.json()["id"]

    failed_detail = client.get(f"/api/documents/{doc_id}", headers=headers).json()
    assert failed_detail["status"] == "Failed"
    assert failed_detail["chunk_count"] is None
    assert (
        get_document_chunk_ids(
            document_id=doc_id,
            chroma_dir=isolated_phase6_settings.chroma_db_dir,
            collection_name=isolated_phase6_settings.chroma_collection_name,
        )
        == []
    )
    assert (
        db_session.scalar(
            select(DocumentPage).where(DocumentPage.document_id == uuid.UUID(doc_id))
        )
        is None
    )

    # Restore upsert and retry -> succeeds cleanly
    monkeypatch.setattr(
        "app.services.document_processing.upsert_document_chunks",
        upsert_document_chunks,
    )
    retry_res = client.post(f"/api/documents/{doc_id}/retry", headers=headers)
    assert retry_res.status_code == 200

    recovered = client.get(f"/api/documents/{doc_id}", headers=headers).json()
    assert recovered["status"] == "Completed"
    assert recovered["chunk_count"] >= 1
    assert (
        len(
            get_document_chunk_ids(
                document_id=doc_id,
                chroma_dir=isolated_phase6_settings.chroma_db_dir,
                collection_name=isolated_phase6_settings.chroma_collection_name,
            )
        )
        == recovered["chunk_count"]
    )
