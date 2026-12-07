"""Controlled local/deployment loader for shared read-only central Hyundai brochures."""

from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.models.document import Document, DocumentStatus, DocumentVisibility
from app.services.document_processing import extract_and_persist_document
from app.services.storage import (
    resolve_stored_path,
    safe_remove_file,
    save_validated_local_pdf,
)
from app.services.vector_store import delete_document_chunks


def load_central_brochure_file(
    *,
    pdf_path: Path,
    vehicle_model: str,
    db: Session,
    settings: Settings,
    replace_existing: bool = False,
) -> Document:
    """Validate, copy into central storage, and extract a shared read-only brochure."""
    cleaned_model = vehicle_model.strip()
    if len(cleaned_model) < 2:
        raise ValueError("Vehicle model must be at least 2 characters.")

    existing = db.scalar(
        select(Document).where(
            Document.visibility == DocumentVisibility.GLOBAL,
            Document.original_filename == pdf_path.name,
            Document.vehicle_model == cleaned_model,
        )
    )
    if existing is not None:
        if not replace_existing:
            return existing
        old_path = resolve_stored_path(
            settings.file_storage_path, existing.storage_relative_path
        )
        delete_document_chunks(
            document_id=str(existing.id),
            chroma_dir=settings.chroma_db_dir,
            collection_name=settings.chroma_collection_name,
        )
        db.delete(existing)
        db.commit()
        safe_remove_file(old_path)

    stored = save_validated_local_pdf(
        source_path=pdf_path,
        scope_folder="central",
        storage_root=settings.file_storage_path,
        max_size_bytes=settings.max_upload_size_bytes,
    )

    document = Document(
        user_id=None,
        original_filename=stored.original_filename,
        stored_filename=stored.stored_filename,
        storage_relative_path=stored.storage_relative_path,
        mime_type=stored.mime_type,
        file_size_bytes=stored.file_size_bytes,
        vehicle_model=cleaned_model,
        visibility=DocumentVisibility.GLOBAL,
        status=DocumentStatus.PENDING,
    )
    db.add(document)
    try:
        db.commit()
    except Exception:
        db.rollback()
        safe_remove_file(stored.absolute_path)
        raise

    db.refresh(document)
    extract_and_persist_document(
        document_id=document.id,
        db=db,
        settings=settings,
    )
    db.refresh(document)
    return document
