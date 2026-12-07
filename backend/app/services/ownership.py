"""User-scoped ownership and isolation query helpers for documents and chat sessions."""

import uuid

from fastapi import HTTPException, status
from sqlalchemy import desc, or_, select
from sqlalchemy.orm import Session, selectinload

from app.models.chat import ChatSession
from app.models.document import Document, DocumentStatus, DocumentVisibility


def list_user_private_documents(db: Session, user_id: uuid.UUID) -> list[Document]:
    """Return private PDF documents owned strictly by user_id."""
    return list(
        db.scalars(
            select(Document)
            .where(
                Document.user_id == user_id,
                Document.visibility == DocumentVisibility.PRIVATE,
            )
            .order_by(desc(Document.uploaded_at))
        ).all()
    )


def list_published_central_documents(db: Session) -> list[Document]:
    """Return completed central Hyundai brochures readable by all authenticated users."""
    return list(
        db.scalars(
            select(Document)
            .where(
                Document.visibility == DocumentVisibility.GLOBAL,
                Document.status == DocumentStatus.COMPLETED,
            )
            .order_by(desc(Document.uploaded_at))
        ).all()
    )


def list_queryable_documents_for_user(
    db: Session,
    user_id: uuid.UUID,
) -> list[Document]:
    """Return completed documents eligible for a user's RAG context (central + own private)."""
    return list(
        db.scalars(
            select(Document)
            .where(
                Document.status == DocumentStatus.COMPLETED,
                or_(
                    Document.visibility == DocumentVisibility.GLOBAL,
                    Document.user_id == user_id,
                ),
            )
            .order_by(desc(Document.uploaded_at))
        ).all()
    )


def get_accessible_document_for_user(
    db: Session,
    document_id: uuid.UUID,
    user_id: uuid.UUID,
) -> Document:
    """Return a document if owned by user_id or a completed central brochure; else 404."""
    document = db.scalar(select(Document).where(Document.id == document_id))
    if document is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )

    if document.visibility == DocumentVisibility.GLOBAL:
        if document.status == DocumentStatus.COMPLETED:
            return document
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )

    if document.user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )
    return document


def get_modifiable_private_document_for_user(
    db: Session,
    document_id: uuid.UUID,
    user_id: uuid.UUID,
) -> Document:
    """Return an owned private document; block central modification (403) and others' docs (404)."""
    document = db.scalar(select(Document).where(Document.id == document_id))
    if document is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )

    if document.visibility == DocumentVisibility.GLOBAL:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Central brochures are read-only and cannot be modified or deleted.",
        )

    if document.user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )
    return document


def list_user_chat_sessions(db: Session, user_id: uuid.UUID) -> list[ChatSession]:
    """Return chat sessions owned strictly by user_id."""
    return list(
        db.scalars(
            select(ChatSession)
            .where(ChatSession.user_id == user_id)
            .order_by(desc(ChatSession.updated_at))
        ).all()
    )


def get_owned_chat_session(
    db: Session,
    session_id: uuid.UUID,
    user_id: uuid.UUID,
    *,
    load_messages: bool = False,
) -> ChatSession:
    """Fetch a chat session only if owned by user_id; otherwise raise 404."""
    stmt = select(ChatSession).where(
        ChatSession.id == session_id,
        ChatSession.user_id == user_id,
    )
    if load_messages:
        stmt = stmt.options(selectinload(ChatSession.messages))

    session = db.scalar(stmt)
    if session is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Chat session not found.",
        )
    return session
