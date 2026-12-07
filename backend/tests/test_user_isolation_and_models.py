"""Tests for user-only isolation, document ownership, chat-session scoping, and ORM cascades."""

from fastapi import HTTPException
from fastapi.testclient import TestClient
import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.chat import ChatMessage, ChatRole, ChatSession
from app.models.document import Document, DocumentStatus, DocumentVisibility
from app.models.user import User
from app.services.ownership import (
    get_accessible_document_for_user,
    get_modifiable_private_document_for_user,
    get_owned_chat_session,
    list_published_central_documents,
    list_queryable_documents_for_user,
    list_user_chat_sessions,
    list_user_private_documents,
)


def _create_user(db: Session, email: str, full_name: str) -> User:
    user = User(
        email=email,
        full_name=full_name,
        password_hash=hash_password("Password123!"),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def test_admin_endpoints_are_removed_in_user_only_app(client: TestClient) -> None:
    reg = client.post(
        "/api/auth/register",
        json={
            "email": "user.only@example.com",
            "full_name": "Ordinary User",
            "password": "Password123!",
        },
    )
    assert reg.status_code == 201
    assert reg.json()["user"]["role"] == "user"

    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    assert client.get("/api/admin/stats", headers=headers).status_code == 404
    assert client.get("/api/admin/users", headers=headers).status_code == 404


def test_private_document_ownership_and_central_readonly(db_session: Session) -> None:
    user_a = _create_user(db_session, "usera@example.com", "User A")
    user_b = _create_user(db_session, "userb@example.com", "User B")

    central_completed = Document(
        user_id=user_a.id,
        original_filename="central_alcazar.pdf",
        stored_filename="uuid-central-alcazar.pdf",
        storage_relative_path="central/uuid-central-alcazar.pdf",
        mime_type="application/pdf",
        file_size_bytes=512000,
        vehicle_model="Alcazar",
        visibility=DocumentVisibility.GLOBAL,
        status=DocumentStatus.COMPLETED,
        page_count=20,
        chunk_count=32,
    )
    central_pending = Document(
        user_id=user_a.id,
        original_filename="central_pending.pdf",
        stored_filename="uuid-central-pending.pdf",
        storage_relative_path="central/uuid-central-pending.pdf",
        mime_type="application/pdf",
        file_size_bytes=128000,
        vehicle_model="Creta",
        visibility=DocumentVisibility.GLOBAL,
        status=DocumentStatus.PENDING,
    )
    private_a_completed = Document(
        user_id=user_a.id,
        original_filename="a_creta.pdf",
        stored_filename="uuid-a-creta.pdf",
        storage_relative_path=f"{user_a.id}/uuid-a-creta.pdf",
        mime_type="application/pdf",
        file_size_bytes=204800,
        vehicle_model="Creta",
        visibility=DocumentVisibility.PRIVATE,
        status=DocumentStatus.COMPLETED,
    )
    private_a_failed = Document(
        user_id=user_a.id,
        original_filename="a_failed.pdf",
        stored_filename="uuid-a-failed.pdf",
        storage_relative_path=f"{user_a.id}/uuid-a-failed.pdf",
        mime_type="application/pdf",
        file_size_bytes=102400,
        vehicle_model="i20",
        visibility=DocumentVisibility.PRIVATE,
        status=DocumentStatus.FAILED,
    )
    private_b = Document(
        user_id=user_b.id,
        original_filename="b_verna.pdf",
        stored_filename="uuid-b-verna.pdf",
        storage_relative_path=f"{user_b.id}/uuid-b-verna.pdf",
        mime_type="application/pdf",
        file_size_bytes=300000,
        vehicle_model="Verna",
        visibility=DocumentVisibility.PRIVATE,
        status=DocumentStatus.COMPLETED,
    )
    db_session.add_all(
        [central_completed, central_pending, private_a_completed, private_a_failed, private_b]
    )
    db_session.commit()

    # Private document listing is strictly owner-scoped
    assert {d.id for d in list_user_private_documents(db_session, user_a.id)} == {
        private_a_completed.id,
        private_a_failed.id,
    }
    assert {d.id for d in list_user_private_documents(db_session, user_b.id)} == {
        private_b.id
    }

    # Published central list excludes Pending central docs
    assert [d.id for d in list_published_central_documents(db_session)] == [
        central_completed.id
    ]

    # Queryable RAG scope returns Completed Central + User's own Completed Private only
    assert {d.id for d in list_queryable_documents_for_user(db_session, user_a.id)} == {
        central_completed.id,
        private_a_completed.id,
    }
    assert {d.id for d in list_queryable_documents_for_user(db_session, user_b.id)} == {
        central_completed.id,
        private_b.id,
    }

    # User B can read Completed central brochure, but not Pending central or User A's private PDF
    assert (
        get_accessible_document_for_user(db_session, central_completed.id, user_b.id).id
        == central_completed.id
    )
    with pytest.raises(HTTPException) as exc_pending:
        get_accessible_document_for_user(db_session, central_pending.id, user_b.id)
    assert exc_pending.value.status_code == 404

    with pytest.raises(HTTPException) as exc_cross_read:
        get_accessible_document_for_user(db_session, private_a_completed.id, user_b.id)
    assert exc_cross_read.value.status_code == 404

    # Users can modify/delete their own private PDFs, never another user's or central PDFs
    assert (
        get_modifiable_private_document_for_user(
            db_session, private_a_completed.id, user_a.id
        ).id
        == private_a_completed.id
    )
    with pytest.raises(HTTPException) as exc_central_mod:
        get_modifiable_private_document_for_user(
            db_session, central_completed.id, user_a.id
        )
    assert exc_central_mod.value.status_code == 403

    with pytest.raises(HTTPException) as exc_cross_mod:
        get_modifiable_private_document_for_user(
            db_session, private_a_completed.id, user_b.id
        )
    assert exc_cross_mod.value.status_code == 404


def test_chat_session_isolation_and_cascade_deletes(db_session: Session) -> None:
    user_a = _create_user(db_session, "chata@example.com", "Chat User A")
    user_b = _create_user(db_session, "chatb@example.com", "Chat User B")

    session_a = ChatSession(
        user_id=user_a.id,
        title="Alcazar Inquiry",
        vehicle_model="Alcazar",
    )
    session_b = ChatSession(
        user_id=user_b.id,
        title="Verna Inquiry",
        vehicle_model="Verna",
    )
    db_session.add_all([session_a, session_b])
    db_session.flush()

    msg_a = ChatMessage(
        session_id=session_a.id,
        role=ChatRole.ASSISTANT,
        content="Alcazar supports 6- and 7-seater configurations.",
        sources=[{"filename": "alcazar.pdf", "page_number": 3, "source_type": "Central"}],
    )
    db_session.add(msg_a)
    db_session.commit()

    assert [s.id for s in list_user_chat_sessions(db_session, user_a.id)] == [session_a.id]
    assert [s.id for s in list_user_chat_sessions(db_session, user_b.id)] == [session_b.id]

    loaded_a = get_owned_chat_session(
        db_session, session_a.id, user_a.id, load_messages=True
    )
    assert len(loaded_a.messages) == 1
    assert loaded_a.messages[0].sources[0]["page_number"] == 3

    # User B cannot access User A's chat session
    with pytest.raises(HTTPException) as exc_chat:
        get_owned_chat_session(db_session, session_a.id, user_b.id, load_messages=True)
    assert exc_chat.value.status_code == 404

    # Deleting User A cascades to their sessions and messages without touching User B
    db_session.delete(user_a)
    db_session.commit()

    remaining_sessions = list(db_session.scalars(select(ChatSession)).all())
    assert [s.id for s in remaining_sessions] == [session_b.id]
    assert db_session.scalar(select(ChatMessage).where(ChatMessage.session_id == session_a.id)) is None
