"""Pydantic schemas for grounded RAG chat sessions, messages, and source citations."""

from datetime import datetime
from typing import Literal
import uuid

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ChatSessionCreateRequest(BaseModel):
    """Request payload for creating an empty chat session."""

    title: str | None = Field(default=None, max_length=200)
    vehicle_model: str | None = Field(default=None, max_length=120)

    @field_validator("title", "vehicle_model")
    @classmethod
    def _strip_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class ChatSessionRenameRequest(BaseModel):
    """Request payload for renaming a persisted chat session."""

    title: str = Field(..., min_length=1, max_length=200)

    @field_validator("title")
    @classmethod
    def _strip_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Session title cannot be empty.")
        return cleaned


class ChatRequest(BaseModel):
    """Request payload for submitting a question to the RAG pipeline."""

    question: str = Field(..., min_length=1, max_length=2000)
    session_id: uuid.UUID | None = None
    vehicle_model: str | None = Field(default=None, max_length=120)

    @field_validator("question")
    @classmethod
    def _validate_question(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Question cannot be empty.")
        return cleaned

    @field_validator("vehicle_model")
    @classmethod
    def _strip_vehicle_model(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class SourceCitation(BaseModel):
    """Verified brochure source citation derived strictly from retrieved chunks."""

    document_id: str
    filename: str
    vehicle_model: str
    page_number: int = Field(..., ge=1)
    chunk_index: int = Field(..., ge=0)
    similarity: float = Field(..., ge=0.0, le=1.0)
    visibility: Literal["central", "private"]
    source_type: Literal["Central", "Private"]
    excerpt: str = ""
    excerpt_preview: str = ""


class ChatMessageResponse(BaseModel):
    """Serialized chat message returned to the frontend."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    session_id: uuid.UUID
    role: Literal["user", "assistant"]
    content: str
    sources: list[SourceCitation] = Field(default_factory=list)
    created_at: datetime


class ChatSessionResponse(BaseModel):
    """Serialized chat session metadata."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    title: str
    vehicle_model: str | None = None
    created_at: datetime
    updated_at: datetime


class ChatSessionListResponse(BaseModel):
    """List of chat sessions owned by the authenticated user."""

    items: list[ChatSessionResponse]
    total: int


class ChatSessionDetailResponse(BaseModel):
    """Detailed chat session view with ordered conversation messages."""

    session: ChatSessionResponse
    messages: list[ChatMessageResponse]


class ChatTurnResponse(BaseModel):
    """Complete RAG response turn persisted into a chat session."""

    session: ChatSessionResponse
    user_message: ChatMessageResponse
    assistant_message: ChatMessageResponse
    query_intent: str


class ChatSessionDeleteResponse(BaseModel):
    """Confirmation payload after deleting a chat session."""

    message: str
    session_id: uuid.UUID
