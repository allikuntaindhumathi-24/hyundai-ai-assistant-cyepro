"""Phase 7 tests for Gemini RAG pipeline, citation validation, and user-isolated chat persistence."""

from pathlib import Path
from types import SimpleNamespace
import uuid

from fastapi.testclient import TestClient
import pymupdf as fitz
import pytest
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.main import app
from app.models.document import Document, DocumentStatus, DocumentVisibility
from app.services.central_loader import load_central_brochure_file
from app.services.query_planner import QueryIntent, analyze_user_query
from app.services.rag_chat import (
    UNAVAILABLE_FALLBACK_MESSAGE,
    clear_genai_client_cache,
    validate_and_extract_citations,
)
from app.services.vector_store import RetrievedChunk, _cached_persistent_client


def _build_pdf_bytes(pages: list[str]) -> bytes:
    doc = fitz.open()
    for text in pages:
        page = doc.new_page()
        page.insert_text((72, 72), text)
    data = doc.tobytes()
    doc.close()
    return data


def _register_and_headers(
    client: TestClient,
    email: str,
    name: str,
) -> tuple[str, dict[str, str]]:
    res = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": name, "password": "Password123!"},
    )
    assert res.status_code == 201
    payload = res.json()
    return payload["user"]["id"], {"Authorization": f"Bearer {payload['access_token']}"}


@pytest.fixture()
def isolated_rag_settings(tmp_path: Path) -> Settings:
    """Provide isolated storage, ChromaDB collection, and dummy Gemini key per test."""
    test_settings = Settings(
        file_storage_path=tmp_path / "uploads",
        chroma_db_dir=tmp_path / "chroma_db",
        chroma_collection_name=f"test_rag_{uuid.uuid4().hex[:8]}",
        chunk_size_tokens=120,
        chunk_overlap_tokens=20,
        rag_top_k=5,
        gemini_api_key="test-dummy-gemini-key-not-real",
        gemini_model="gemini-3.5-flash",
        gemini_temperature=0.1,
    )
    app.dependency_overrides[get_settings] = lambda: test_settings
    clear_genai_client_cache()
    try:
        yield test_settings
    finally:
        app.dependency_overrides.pop(get_settings, None)
        _cached_persistent_client.cache_clear()
        clear_genai_client_cache()


class _FakeGenAIClient:
    """Deterministic fake Google GenAI client capturing prompts and returning canned text."""

    def __init__(self, responder):
        self.calls: list[dict] = []

        class _Models:
            def __init__(self, outer):
                self._outer = outer

            def generate_content(self, *, model, contents, config):
                self._outer.calls.append(
                    {"model": model, "contents": contents, "config": config}
                )
                return responder(model=model, contents=contents, config=config)

        self.models = _Models(self)


def test_query_planner_detects_supported_intents() -> None:
    qa_plan = analyze_user_query("What is the ground clearance of Hyundai Creta?")
    assert qa_plan.intent == QueryIntent.GENERAL_QA
    assert qa_plan.vehicle_models == ["Creta"]

    compare_plan = analyze_user_query("Compare Hyundai Alcazar and Creta")
    assert compare_plan.intent == QueryIntent.VEHICLE_COMPARISON
    assert compare_plan.vehicle_models == ["Alcazar", "Creta"]

    variant_plan = analyze_user_query("Compare Creta SX and SX(O) variants")
    assert variant_plan.intent == QueryIntent.VARIANT_COMPARISON
    assert "Creta" in variant_plan.vehicle_models

    rec_plan = analyze_user_query("Which Hyundai car is suitable for a 7-seater family?")
    assert rec_plan.intent == QueryIntent.RECOMMENDATION


def test_missing_gemini_api_key_returns_503_without_persistence(
    client: TestClient,
    tmp_path: Path,
) -> None:
    no_key_settings = Settings(
        file_storage_path=tmp_path / "uploads",
        chroma_db_dir=tmp_path / "chroma_db",
        chroma_collection_name=f"test_nokey_{uuid.uuid4().hex[:8]}",
        gemini_api_key=None,
    )
    app.dependency_overrides[get_settings] = lambda: no_key_settings
    clear_genai_client_cache()
    try:
        _, headers = _register_and_headers(client, "nokey@example.com", "No Key User")
        res = client.post(
            "/api/chat",
            json={"question": "What engine does Hyundai Creta use?"},
            headers=headers,
        )
        assert res.status_code == 503
        assert "GEMINI_API_KEY" in res.json()["detail"]

        sessions_res = client.get("/api/chat/sessions", headers=headers)
        assert sessions_res.status_code == 200
        assert sessions_res.json()["total"] == 0
    finally:
        app.dependency_overrides.pop(get_settings, None)
        clear_genai_client_cache()


def test_grounded_rag_answer_with_central_and_private_citations(
    client: TestClient,
    db_session: Session,
    isolated_rag_settings: Settings,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _, headers = _register_and_headers(client, "raguser@example.com", "Rag User")

    central_pdf = tmp_path / "hyundai_creta_official.pdf"
    central_pdf.write_bytes(
        _build_pdf_bytes(
            [
                "Hyundai Creta features a 1.5L MPi petrol engine producing 115 PS power and panoramic sunroof.",
                "Hyundai Creta offers 6 airbags standard, ADAS Level 2, and dual 10.25-inch displays.",
            ]
        )
    )
    central_doc = load_central_brochure_file(
        pdf_path=central_pdf,
        vehicle_model="Creta",
        db=db_session,
        settings=isolated_rag_settings,
    )
    assert central_doc.status == DocumentStatus.COMPLETED

    private_bytes = _build_pdf_bytes(
        [
            "Dealer quote notes: Hyundai Creta SX Tech private fleet discount includes extended 5-year warranty."
        ]
    )
    upload_res = client.post(
        "/api/documents/upload",
        data={"vehicle_model": "Creta"},
        files={"file": ("dealer_notes.pdf", private_bytes, "application/pdf")},
        headers=headers,
    )
    assert upload_res.status_code == 201
    private_doc_id = upload_res.json()["id"]

    fake_client = _FakeGenAIClient(
        lambda **_kw: SimpleNamespace(
            text=(
                "The Hyundai Creta comes with a 1.5L MPi petrol engine (115 PS) and a panoramic sunroof. "
                "Your private notes also mention an extended 5-year warranty.\n"
                "SOURCES_USED: hyundai_creta_official.pdf|1; dealer_notes.pdf|1"
            )
        )
    )
    monkeypatch.setattr(
        "app.services.rag_chat._get_cached_genai_client",
        lambda _key, _timeout: fake_client,
    )

    chat_res = client.post(
        "/api/chat",
        json={"question": "Tell me about the Creta 1.5L engine and private warranty notes"},
        headers=headers,
    )
    assert chat_res.status_code == 200
    payload = chat_res.json()

    assert len(fake_client.calls) == 1
    assert fake_client.calls[0]["model"] == "gemini-3.5-flash"
    assert "<retrieved_excerpts>" in fake_client.calls[0]["contents"]

    assistant = payload["assistant_message"]
    assert "1.5L MPi petrol engine" in assistant["content"]
    assert "SOURCES_USED" not in assistant["content"]

    citations = assistant["sources"]
    assert len(citations) == 2
    by_doc = {item["document_id"]: item for item in citations}
    assert str(central_doc.id) in by_doc
    assert private_doc_id in by_doc

    assert by_doc[str(central_doc.id)]["visibility"] == "central"
    assert by_doc[str(central_doc.id)]["source_type"] == "Central"
    assert by_doc[str(central_doc.id)]["page_number"] == 1
    assert by_doc[str(central_doc.id)]["excerpt"]

    assert by_doc[private_doc_id]["visibility"] == "private"
    assert by_doc[private_doc_id]["source_type"] == "Private"
    assert by_doc[private_doc_id]["filename"] == "dealer_notes.pdf"


def test_citation_validator_rejects_hallucinated_sources() -> None:
    retrieved = [
        RetrievedChunk(
            chunk_id="c1",
            document_id=str(uuid.uuid4()),
            user_id="user-1",
            visibility="global",
            filename="creta.pdf",
            vehicle_model="Creta",
            page_number=2,
            chunk_index=0,
            text="Hyundai Creta offers 6 airbags and electronic stability control.",
            distance=0.2,
            similarity=0.8,
        )
    ]

    # Hallucinated filename & wrong page number must be rejected completely
    answer, sources = validate_and_extract_citations(
        raw_model_output=(
            "Hyundai Creta has a 3.0L V6 engine.\n"
            "SOURCES_USED: fabricated.pdf|99; creta.pdf|15"
        ),
        retrieved_chunks=retrieved,
    )
    assert answer == UNAVAILABLE_FALLBACK_MESSAGE
    assert sources == []


def test_empty_knowledge_base_returns_exact_fallback_without_calling_gemini(
    client: TestClient,
    isolated_rag_settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def _must_not_call(*_args, **_kwargs):
        raise AssertionError("Gemini should not be called when zero completed documents exist")

    monkeypatch.setattr("app.services.rag_chat._get_cached_genai_client", _must_not_call)

    _, headers = _register_and_headers(client, "emptykb@example.com", "Empty KB User")
    res = client.post(
        "/api/chat",
        json={"question": "What is the price of Hyundai Tucson?"},
        headers=headers,
    )
    assert res.status_code == 200
    body = res.json()
    assert body["assistant_message"]["content"] == UNAVAILABLE_FALLBACK_MESSAGE
    assert body["assistant_message"]["sources"] == []


def test_gemini_api_failure_returns_502_safely(
    client: TestClient,
    isolated_rag_settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _, headers = _register_and_headers(client, "failgem@example.com", "Fail Gemini User")
    pdf_bytes = _build_pdf_bytes(["Hyundai Verna turbo petrol delivers 160 PS power."])
    upload_res = client.post(
        "/api/documents/upload",
        data={"vehicle_model": "Verna"},
        files={"file": ("verna.pdf", pdf_bytes, "application/pdf")},
        headers=headers,
    )
    assert upload_res.status_code == 201

    def _boom(**_kwargs):
        raise TimeoutError("simulated upstream timeout with no secret")

    monkeypatch.setattr(
        "app.services.rag_chat._get_cached_genai_client",
        lambda _k, _t: _FakeGenAIClient(_boom),
    )

    res = client.post(
        "/api/chat",
        json={"question": "What power does the Verna turbo petrol make?"},
        headers=headers,
    )
    assert res.status_code == 502
    assert "test-dummy-gemini-key" not in res.text
    assert client.get("/api/chat/sessions", headers=headers).json()["total"] == 0


def test_gemini_permission_denied_returns_sanitized_billing_message(
    client: TestClient,
    isolated_rag_settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _, headers = _register_and_headers(client, "perm403@example.com", "Perm User")
    pdf_bytes = _build_pdf_bytes(["Hyundai Creta delivers 115 PS petrol power."])
    upload_res = client.post(
        "/api/documents/upload",
        data={"vehicle_model": "Creta"},
        files={"file": ("creta_403.pdf", pdf_bytes, "application/pdf")},
        headers=headers,
    )
    assert upload_res.status_code == 201

    class _FakePermissionError(Exception):
        code = 403

    def _deny(**_kwargs):
        raise _FakePermissionError(
            "403 PERMISSION_DENIED. The Gemini API free tier is not available for this project "
            "using key test-dummy-gemini-key-not-real."
        )

    monkeypatch.setattr(
        "app.services.rag_chat._get_cached_genai_client",
        lambda _k, _t: _FakeGenAIClient(_deny),
    )

    res = client.post(
        "/api/chat",
        json={"question": "What power does Creta deliver?"},
        headers=headers,
    )
    assert res.status_code == 502
    detail = res.json()["detail"]
    assert "403" in detail
    assert "billing" in detail.lower()
    assert "test-dummy-gemini-key" not in res.text


def test_cross_user_document_and_chat_session_isolation(
    client: TestClient,
    db_session: Session,
    isolated_rag_settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    user_a_id, headers_a = _register_and_headers(client, "isoa@example.com", "User A")
    _, headers_b = _register_and_headers(client, "isob@example.com", "User B")

    secret_pdf = _build_pdf_bytes(
        ["Confidential Fleet Discount Code ALPHA-999 for Hyundai Venue special trim."]
    )
    upload_a = client.post(
        "/api/documents/upload",
        data={"vehicle_model": "Venue"},
        files={"file": ("secret_a.pdf", secret_pdf, "application/pdf")},
        headers=headers_a,
    )
    assert upload_a.status_code == 201

    # Also seed a Pending document for User B (must NOT be queryable in RAG)
    pending_doc = Document(
        user_id=uuid.UUID(user_a_id),
        original_filename="pending.pdf",
        stored_filename="pending.pdf",
        storage_relative_path=f"{user_a_id}/pending.pdf",
        mime_type="application/pdf",
        file_size_bytes=500,
        vehicle_model="Venue",
        visibility=DocumentVisibility.PRIVATE,
        status=DocumentStatus.PENDING,
    )
    db_session.add(pending_doc)
    db_session.commit()

    fake_client = _FakeGenAIClient(
        lambda **_kw: SimpleNamespace(
            text="ALPHA-999 applies to Venue.\nSOURCES_USED: secret_a.pdf|1"
        )
    )
    monkeypatch.setattr(
        "app.services.rag_chat._get_cached_genai_client",
        lambda _k, _t: fake_client,
    )

    # User A sees own completed doc and creates a chat session
    res_a = client.post(
        "/api/chat",
        json={"question": "What is the fleet discount code for Hyundai Venue?"},
        headers=headers_a,
    )
    assert res_a.status_code == 200
    session_a_id = res_a.json()["session"]["id"]
    assert res_a.json()["assistant_message"]["sources"][0]["filename"] == "secret_a.pdf"

    # User B has zero completed docs and must receive fallback without seeing User A's PDF
    res_b = client.post(
        "/api/chat",
        json={"question": "What is the fleet discount code for Hyundai Venue?"},
        headers=headers_b,
    )
    assert res_b.status_code == 200
    assert res_b.json()["assistant_message"]["content"] == UNAVAILABLE_FALLBACK_MESSAGE
    assert res_b.json()["assistant_message"]["sources"] == []

    # User B cannot access, continue, rename, or delete User A's chat session
    assert client.get(f"/api/chat/sessions/{session_a_id}", headers=headers_b).status_code == 404
    assert (
        client.patch(
            f"/api/chat/sessions/{session_a_id}",
            json={"title": "Hijacked"},
            headers=headers_b,
        ).status_code
        == 404
    )
    assert client.delete(f"/api/chat/sessions/{session_a_id}", headers=headers_b).status_code == 404
    assert (
        client.post(
            "/api/chat",
            json={"question": "Follow up", "session_id": session_a_id},
            headers=headers_b,
        ).status_code
        == 404
    )


def test_chat_session_crud_and_validation(
    client: TestClient,
    isolated_rag_settings: Settings,
) -> None:
    _, headers = _register_and_headers(client, "crud@example.com", "CRUD User")

    # Empty session create
    create_res = client.post(
        "/api/chat/sessions",
        json={"title": "Creta Research", "vehicle_model": "Creta"},
        headers=headers,
    )
    assert create_res.status_code == 201
    session_id = create_res.json()["id"]
    assert create_res.json()["title"] == "Creta Research"
    assert create_res.json()["vehicle_model"] == "Creta"

    # Validation checks
    assert (
        client.post("/api/chat", json={"question": "   "}, headers=headers).status_code == 422
    )
    assert (
        client.patch(
            f"/api/chat/sessions/{session_id}",
            json={"title": "   "},
            headers=headers,
        ).status_code
        == 422
    )

    # Append message turn into created session
    turn_res = client.post(
        "/api/chat",
        json={"question": "What trims exist?", "session_id": session_id},
        headers=headers,
    )
    assert turn_res.status_code == 200
    assert turn_res.json()["session"]["id"] == session_id

    # Rename & verify detail messages persisted
    rename_res = client.patch(
        f"/api/chat/sessions/{session_id}",
        json={"title": "Creta Trims Renamed"},
        headers=headers,
    )
    assert rename_res.status_code == 200
    assert rename_res.json()["title"] == "Creta Trims Renamed"

    detail_res = client.get(f"/api/chat/sessions/{session_id}", headers=headers)
    assert detail_res.status_code == 200
    assert detail_res.json()["session"]["title"] == "Creta Trims Renamed"
    assert len(detail_res.json()["messages"]) == 2
    assert detail_res.json()["messages"][0]["role"] == "user"
    assert detail_res.json()["messages"][1]["role"] == "assistant"

    # Delete
    del_res = client.delete(f"/api/chat/sessions/{session_id}", headers=headers)
    assert del_res.status_code == 200
    assert client.get(f"/api/chat/sessions/{session_id}", headers=headers).status_code == 404


def test_duplicate_filename_citations_disambiguate_by_document_id() -> None:
    central_doc_id = str(uuid.uuid4())
    private_doc_id = str(uuid.uuid4())

    chunks = [
        RetrievedChunk(
            chunk_id="central-c1",
            document_id=central_doc_id,
            user_id="system",
            visibility="global",
            filename="creta.pdf",
            vehicle_model="Creta",
            page_number=1,
            chunk_index=0,
            text="Central official Creta brochure specifies 190mm ground clearance.",
            distance=0.15,
            similarity=0.85,
        ),
        RetrievedChunk(
            chunk_id="private-c1",
            document_id=private_doc_id,
            user_id="user-1",
            visibility="private",
            filename="creta.pdf",
            vehicle_model="Creta",
            page_number=1,
            chunk_index=0,
            text="Private dealer sheet lists loyalty bonus of Rs. 25,000 on Creta.",
            distance=0.18,
            similarity=0.82,
        ),
    ]

    answer, citations = validate_and_extract_citations(
        raw_model_output=(
            "Central Creta ground clearance is 190mm and private dealer bonus is Rs. 25,000.\n"
            f"SOURCES_USED: {central_doc_id}|1; {private_doc_id}|1"
        ),
        retrieved_chunks=chunks,
    )
    assert "190mm" in answer
    assert len(citations) == 2
    assert {c.document_id for c in citations} == {central_doc_id, private_doc_id}
    by_id = {c.document_id: c for c in citations}
    assert by_id[central_doc_id].visibility == "central"
    assert by_id[central_doc_id].source_type == "Central"
    assert by_id[private_doc_id].visibility == "private"
    assert by_id[private_doc_id].source_type == "Private"

    # Also verify Excerpt index disambiguation selects only the referenced private document
    answer2, citations2 = validate_and_extract_citations(
        raw_model_output="Private dealer bonus is Rs. 25,000.\nSOURCES_USED: Excerpt 2",
        retrieved_chunks=chunks,
    )
    assert len(citations2) == 1
    assert citations2[0].document_id == private_doc_id
    assert citations2[0].visibility == "private"


def test_vehicle_comparison_rag_and_missing_model_detection(
    client: TestClient,
    db_session: Session,
    isolated_rag_settings: Settings,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _, headers = _register_and_headers(client, "compare@example.com", "Compare User")

    creta_pdf = tmp_path / "creta_brochure.pdf"
    creta_pdf.write_bytes(
        _build_pdf_bytes(
            ["Hyundai Creta offers 1.5L MPi petrol 115 PS, panoramic sunroof, and 433L boot space."]
        )
    )
    venue_pdf = tmp_path / "venue_brochure.pdf"
    venue_pdf.write_bytes(
        _build_pdf_bytes(
            ["Hyundai Venue offers 1.0L Turbo GDi petrol 120 PS, electric sunroof, and 350L boot space."]
        )
    )
    creta_doc = load_central_brochure_file(
        pdf_path=creta_pdf,
        vehicle_model="Creta",
        db=db_session,
        settings=isolated_rag_settings,
    )
    venue_doc = load_central_brochure_file(
        pdf_path=venue_pdf,
        vehicle_model="Venue",
        db=db_session,
        settings=isolated_rag_settings,
    )

    fake_client = _FakeGenAIClient(
        lambda **_kw: SimpleNamespace(
            text=(
                "| Feature | Hyundai Creta | Hyundai Venue |\n"
                "| --- | --- | --- |\n"
                "| Boot Space | 433L | 350L |\n\n"
                "- Creta provides larger boot capacity while Venue has compact turbo power.\n"
                f"SOURCES_USED: {creta_doc.id}|1; {venue_doc.id}|1"
            )
        )
    )
    monkeypatch.setattr(
        "app.services.rag_chat._get_cached_genai_client",
        lambda _k, _t: fake_client,
    )

    res = client.post(
        "/api/chat",
        json={"question": "Compare Hyundai Creta and Venue"},
        headers=headers,
    )
    assert res.status_code == 200
    body = res.json()
    assert body["query_intent"] == "vehicle_comparison"
    assert "| Hyundai Creta | Hyundai Venue |" in body["assistant_message"]["content"]
    cited_ids = {s["document_id"] for s in body["assistant_message"]["sources"]}
    assert cited_ids == {str(creta_doc.id), str(venue_doc.id)}

    # Comparing Creta against an unindexed model (Tucson) marks <missing_models> in prompt
    client.post(
        "/api/chat",
        json={"question": "Compare Hyundai Creta and Tucson"},
        headers=headers,
    )
    second_prompt = fake_client.calls[1]["contents"]
    assert "<missing_models>" in second_prompt
    assert "Tucson" in second_prompt


def test_empty_created_session_auto_titles_on_first_question(
    client: TestClient,
    isolated_rag_settings: Settings,
) -> None:
    _, headers = _register_and_headers(client, "autotitle@example.com", "Auto Title")

    created = client.post("/api/chat/sessions", json={}, headers=headers)
    assert created.status_code == 201
    session_id = created.json()["id"]
    assert created.json()["title"] == "New Hyundai Chat"

    turn = client.post(
        "/api/chat",
        json={"question": "Compare Hyundai Creta and Alcazar boot space", "session_id": session_id},
        headers=headers,
    )
    assert turn.status_code == 200
    assert turn.json()["session"]["id"] == session_id
    assert turn.json()["session"]["title"] == "Compare Hyundai Creta and Alcazar boot space"
