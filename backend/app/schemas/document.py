"""Document metadata response schemas (never exposing local filesystem paths)."""

from datetime import datetime
import uuid

from pydantic import BaseModel, ConfigDict

from app.models.document import DocumentStatus, DocumentVisibility


class DocumentResponse(BaseModel):
    """Public metadata for an accessible Hyundai PDF brochure."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    original_filename: str
    mime_type: str
    file_size_bytes: int
    vehicle_model: str
    visibility: DocumentVisibility = DocumentVisibility.PRIVATE
    status: DocumentStatus
    error_message: str | None = None
    page_count: int | None = None
    chunk_count: int | None = None
    pdf_metadata: dict[str, str] | None = None
    uploaded_at: datetime
    updated_at: datetime


class DocumentListResponse(BaseModel):
    """Counted list of documents."""

    items: list[DocumentResponse]
    total: int


class DocumentDeleteResponse(BaseModel):
    """Confirmation returned after deleting an owned private document."""

    message: str
    document_id: uuid.UUID
