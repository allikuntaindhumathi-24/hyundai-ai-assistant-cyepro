"""Authenticated RAG chat and persisted conversation session endpoints."""

from datetime import datetime, timezone
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models.chat import ChatMessage, ChatRole, ChatSession
from app.models.user import User
from app.schemas.chat import (
    ChatMessageResponse,
    ChatRequest,
    ChatSessionCreateRequest,
    ChatSessionDeleteResponse,
    ChatSessionDetailResponse,
    ChatSessionListResponse,
    ChatSessionRenameRequest,
    ChatSessionResponse,
    ChatTurnResponse,
    SourceCitation,
)
from app.services.embeddings import EmbeddingGenerationError
from app.services.ownership import (
    get_owned_chat_session,
    list_queryable_documents_for_user,
    list_user_chat_sessions,
)
from app.services.rag_chat import (
    GeminiConfigurationError,
    GeminiGenerationError,
    generate_grounded_rag_answer,
)

router = APIRouter(prefix="/api/chat", tags=["chat"])


def _derive_session_title(question: str) -> str:
    """Build a concise default session title from the first question."""
    normalized = " ".join(question.split())
    if len(normalized) <= 68:
        return normalized
    return f"{normalized[:65].rstrip()}..."


def _serialize_message(message: ChatMessage) -> ChatMessageResponse:
    """Convert a ChatMessage ORM instance into its API response schema."""
    raw_sources = message.sources or []
    parsed_sources = [SourceCitation.model_validate(item) for item in raw_sources]
    return ChatMessageResponse(
        id=message.id,
        session_id=message.session_id,
        role=message.role.value,
        content=message.content,
        sources=parsed_sources,
        created_at=message.created_at,
    )


@router.get("/sessions", response_model=ChatSessionListResponse)
def list_sessions(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ChatSessionListResponse:
    """List all chat sessions owned by the authenticated user."""
    sessions = list_user_chat_sessions(db, current_user.id)
    items = [ChatSessionResponse.model_validate(item) for item in sessions]
    return ChatSessionListResponse(items=items, total=len(items))


@router.post(
    "/sessions",
    response_model=ChatSessionResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_session(
    payload: ChatSessionCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ChatSessionResponse:
    """Create an empty chat session owned by the authenticated user."""
    session = ChatSession(
        user_id=current_user.id,
        title=payload.title or "New Hyundai Chat",
        vehicle_model=payload.vehicle_model,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return ChatSessionResponse.model_validate(session)


@router.get("/sessions/{session_id}", response_model=ChatSessionDetailResponse)
def get_session_detail(
    session_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ChatSessionDetailResponse:
    """Fetch a single owned chat session with its ordered messages."""
    session = get_owned_chat_session(
        db,
        session_id,
        current_user.id,
        load_messages=True,
    )
    return ChatSessionDetailResponse(
        session=ChatSessionResponse.model_validate(session),
        messages=[_serialize_message(msg) for msg in session.messages],
    )


@router.patch("/sessions/{session_id}", response_model=ChatSessionResponse)
def rename_session(
    session_id: uuid.UUID,
    payload: ChatSessionRenameRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ChatSessionResponse:
    """Rename a chat session owned by the authenticated user."""
    session = get_owned_chat_session(db, session_id, current_user.id)
    session.title = payload.title
    session.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(session)
    return ChatSessionResponse.model_validate(session)


@router.delete("/sessions/{session_id}", response_model=ChatSessionDeleteResponse)
def delete_session(
    session_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ChatSessionDeleteResponse:
    """Delete a chat session and all its messages for the owning user."""
    session = get_owned_chat_session(db, session_id, current_user.id)
    db.delete(session)
    db.commit()
    return ChatSessionDeleteResponse(
        message="Chat session deleted successfully.",
        session_id=session_id,
    )


@router.post("", response_model=ChatTurnResponse)
def ask_hyundai_copilot(
    payload: ChatRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> ChatTurnResponse:
    """Execute the grounded RAG pipeline and persist the Q&A turn in a user chat session."""
    target_session: ChatSession | None = None
    if payload.session_id is not None:
        target_session = get_owned_chat_session(db, payload.session_id, current_user.id)

    queryable_docs = list_queryable_documents_for_user(db, current_user.id)
    allowed_document_ids = {str(doc.id) for doc in queryable_docs}
    available_vehicle_models = {doc.vehicle_model for doc in queryable_docs if doc.vehicle_model}

    effective_vehicle_filter = payload.vehicle_model or (
        target_session.vehicle_model if target_session is not None else None
    )

    try:
        rag_result = generate_grounded_rag_answer(
            question=payload.question,
            user_id=str(current_user.id),
            allowed_document_ids=allowed_document_ids,
            available_vehicle_models=available_vehicle_models,
            explicit_vehicle_model=effective_vehicle_filter,
            settings=settings,
        )
    except GeminiConfigurationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except (GeminiGenerationError, EmbeddingGenerationError) as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc

    now = datetime.now(timezone.utc)
    if target_session is None:
        target_session = ChatSession(
            user_id=current_user.id,
            title=_derive_session_title(payload.question),
            vehicle_model=payload.vehicle_model,
        )
        db.add(target_session)
        db.flush()
    else:
        has_existing_messages = (
            db.scalar(
                select(ChatMessage.id)
                .where(ChatMessage.session_id == target_session.id)
                .limit(1)
            )
            is not None
        )
        if not has_existing_messages and target_session.title == "New Hyundai Chat":
            target_session.title = _derive_session_title(payload.question)
        if payload.vehicle_model and not target_session.vehicle_model:
            target_session.vehicle_model = payload.vehicle_model
        target_session.updated_at = now

    user_message = ChatMessage(
        session_id=target_session.id,
        role=ChatRole.USER,
        content=payload.question,
        sources=None,
    )
    assistant_message = ChatMessage(
        session_id=target_session.id,
        role=ChatRole.ASSISTANT,
        content=rag_result.answer,
        sources=[citation.model_dump() for citation in rag_result.sources],
    )
    db.add(user_message)
    db.add(assistant_message)
    db.commit()
    db.refresh(target_session)
    db.refresh(user_message)
    db.refresh(assistant_message)

    return ChatTurnResponse(
        session=ChatSessionResponse.model_validate(target_session),
        user_message=_serialize_message(user_message),
        assistant_message=_serialize_message(assistant_message),
        query_intent=rag_result.query_intent,
    )
