"""User-scoped document upload, retry, download, and deletion operations."""

import logging
import uuid

from fastapi import HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.models.document import Document, DocumentStatus, DocumentVisibility
from app.schemas.document import DocumentDeleteResponse
from app.services.storage import (
    resolve_stored_path,
    safe_remove_file,
    save_validated_pdf,
)
from app.services.vector_store import delete_document_chunks

logger = logging.getLogger(__name__)


async def create_private_document_upload(
    *,
    file: UploadFile,
    vehicle_model: str,
    owner_user_id: uuid.UUID,
    db: Session,
    settings: Settings,
) -> Document:
    """Validate, store, and register a Pending private Hyundai PDF document."""
    cleaned_model = vehicle_model.strip()
    if len(cleaned_model) < 2:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Vehicle model must be at least 2 characters.",
        )

    stored = await save_validated_pdf(
        upload=file,
        scope_folder=str(owner_user_id),
        storage_root=settings.file_storage_path,
        max_size_bytes=settings.max_upload_size_bytes,
    )

    document = Document(
        user_id=owner_user_id,
        original_filename=stored.original_filename,
        stored_filename=stored.stored_filename,
        storage_relative_path=stored.storage_relative_path,
        mime_type=stored.mime_type,
        file_size_bytes=stored.file_size_bytes,
        vehicle_model=cleaned_model,
        visibility=DocumentVisibility.PRIVATE,
        status=DocumentStatus.PENDING,
    )

    db.add(document)
    try:
        db.commit()
    except Exception as exc:
        db.rollback()
        try:
            safe_remove_file(stored.absolute_path)
        except OSError:
            logger.warning(
                "Cleanup failed after DB commit error for %s", stored.absolute_path
            )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to save document metadata.",
        ) from exc

    db.refresh(document)
    return document


def prepare_private_document_retry(
    *,
    document: Document,
    db: Session,
    settings: Settings,
) -> Document:
    """Verify the stored PDF exists and reset status to Pending for re-extraction."""
    file_path = resolve_stored_path(
        settings.file_storage_path,
        document.storage_relative_path,
    )
    if not file_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Stored PDF file could not be found.",
        )

    document.status = DocumentStatus.PENDING
    document.error_message = None
    db.commit()
    db.refresh(document)
    return document


def build_document_download_response(
    *,
    document: Document,
    settings: Settings,
) -> FileResponse:
    """Resolve stored path safely and return a PDF FileResponse."""
    file_path = resolve_stored_path(
        settings.file_storage_path,
        document.storage_relative_path,
    )
    if not file_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Stored PDF file could not be found.",
        )

    return FileResponse(
        path=file_path,
        media_type=document.mime_type,
        filename=document.original_filename,
    )


def delete_private_document_and_artifacts(
    *,
    document: Document,
    db: Session,
    settings: Settings,
) -> DocumentDeleteResponse:
    """Delete ChromaDB vectors, database row (cascading pages), and stored file."""
    document_id = document.id
    file_path = resolve_stored_path(
        settings.file_storage_path,
        document.storage_relative_path,
    )

    try:
        delete_document_chunks(
            document_id=str(document_id),
            chroma_dir=settings.chroma_db_dir,
            collection_name=settings.chroma_collection_name,
        )
    except Exception as exc:
        logger.exception("Failed to remove ChromaDB vectors for document %s", document_id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to delete document vectors from ChromaDB.",
        ) from exc

    db.delete(document)
    try:
        db.commit()
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to delete document record.",
        ) from exc

    try:
        safe_remove_file(file_path)
    except OSError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Document metadata deleted, but removing the stored file failed.",
        ) from exc

    return DocumentDeleteResponse(
        message="Document deleted successfully.",
        document_id=document_id,
    )
