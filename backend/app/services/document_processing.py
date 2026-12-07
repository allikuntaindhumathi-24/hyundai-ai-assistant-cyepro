"""Document extraction, chunking, embedding, and ChromaDB indexing orchestration."""

from dataclasses import dataclass
import logging
import uuid

from sqlalchemy import delete, select
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings
from app.models.document import Document, DocumentPage, DocumentStatus
from app.services.chunker import chunk_document_pages
from app.services.embeddings import EmbeddingGenerationError, embed_texts
from app.services.pdf_extractor import PdfExtractionError, extract_pdf_pages
from app.services.storage import resolve_stored_path
from app.services.vector_store import (
    delete_document_chunks,
    get_document_chunk_ids,
    upsert_document_chunks,
)

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class DocumentExtractionResult:
    """Summary of a completed or failed PDF extraction + vector indexing run."""

    document_id: uuid.UUID
    status: DocumentStatus
    page_count: int
    extracted_pages: int
    chunk_count: int = 0
    error_message: str | None = None


def extract_and_persist_document(
    *,
    document_id: uuid.UUID,
    db: Session,
    settings: Settings,
    force: bool = False,
) -> DocumentExtractionResult:
    """Run Pending -> Processing -> Completed/Failed across extraction and ChromaDB indexing."""
    document = db.scalar(select(Document).where(Document.id == document_id))
    if document is None:
        raise ValueError(f"Document {document_id} not found.")

    # Avoid generating duplicate embeddings if already Completed with indexed vectors.
    if (
        not force
        and document.status == DocumentStatus.COMPLETED
        and (document.chunk_count or 0) > 0
    ):
        existing_ids = get_document_chunk_ids(
            document_id=str(document.id),
            chroma_dir=settings.chroma_db_dir,
            collection_name=settings.chroma_collection_name,
        )
        if existing_ids:
            return DocumentExtractionResult(
                document_id=document.id,
                status=DocumentStatus.COMPLETED,
                page_count=document.page_count or 0,
                extracted_pages=document.page_count or 0,
                chunk_count=len(existing_ids),
            )

    document.status = DocumentStatus.PROCESSING
    document.error_message = None
    db.commit()
    db.refresh(document)

    file_path = resolve_stored_path(
        settings.file_storage_path,
        document.storage_relative_path,
    )

    try:
        extracted = extract_pdf_pages(file_path)

        # Persist extracted page rows first so chunking reads from document_pages.
        db.execute(
            delete(DocumentPage).where(DocumentPage.document_id == document.id)
        )
        db.add_all(
            [
                DocumentPage(
                    document_id=document.id,
                    page_number=page.page_number,
                    text_content=page.text,
                    char_count=len(page.text),
                )
                for page in extracted.pages
            ]
        )
        db.flush()

        stored_pages = list(
            db.scalars(
                select(DocumentPage)
                .where(DocumentPage.document_id == document.id)
                .order_by(DocumentPage.page_number.asc())
            ).all()
        )
        chunks = chunk_document_pages(
            document=document,
            pages=stored_pages,
            chunk_size_tokens=settings.chunk_size_tokens,
            chunk_overlap_tokens=settings.chunk_overlap_tokens,
        )
        if not chunks:
            raise PdfExtractionError("Document produced zero non-empty text chunks.")

        embeddings = embed_texts(
            [chunk.text for chunk in chunks],
            model_name=settings.embedding_model_name,
            expected_dimension=settings.embedding_dimension,
        )

        indexed_count = upsert_document_chunks(
            chunks=chunks,
            embeddings=embeddings,
            chroma_dir=settings.chroma_db_dir,
            collection_name=settings.chroma_collection_name,
        )

        document.page_count = extracted.total_pages
        document.chunk_count = indexed_count
        document.pdf_metadata = extracted.metadata
        document.status = DocumentStatus.COMPLETED
        document.error_message = None
        db.commit()
        db.refresh(document)

        return DocumentExtractionResult(
            document_id=document.id,
            status=DocumentStatus.COMPLETED,
            page_count=extracted.total_pages,
            extracted_pages=len(stored_pages),
            chunk_count=indexed_count,
        )
    except Exception as exc:
        db.rollback()
        logger.warning("PDF processing/indexing failed for document %s: %s", document.id, exc)

        # Clean up any partial vector writes so failed runs leave zero stale chunks.
        try:
            delete_document_chunks(
                document_id=str(document.id),
                chroma_dir=settings.chroma_db_dir,
                collection_name=settings.chroma_collection_name,
            )
        except Exception:
            logger.exception(
                "Best-effort ChromaDB cleanup failed after indexing error for %s",
                document.id,
            )

        if isinstance(exc, (PdfExtractionError, EmbeddingGenerationError)):
            safe_message = str(exc)[:1000]
        else:
            safe_message = "Document processing or vector indexing failed."

        failed_doc = db.scalar(select(Document).where(Document.id == document_id))
        if failed_doc is not None:
            db.execute(
                delete(DocumentPage).where(DocumentPage.document_id == failed_doc.id)
            )
            failed_doc.status = DocumentStatus.FAILED
            failed_doc.error_message = safe_message
            failed_doc.page_count = None
            failed_doc.chunk_count = None
            failed_doc.pdf_metadata = None
            db.commit()

        return DocumentExtractionResult(
            document_id=document_id,
            status=DocumentStatus.FAILED,
            page_count=0,
            extracted_pages=0,
            chunk_count=0,
            error_message=safe_message,
        )


def process_document_background(
    *,
    document_id: uuid.UUID,
    session_factory: sessionmaker[Session],
    settings: Settings,
) -> None:
    """Execute extraction + embedding + ChromaDB indexing inside a dedicated DB session."""
    db = session_factory()
    try:
        extract_and_persist_document(
            document_id=document_id,
            db=db,
            settings=settings,
        )
    except Exception:
        logger.exception("Unhandled background processing error for %s", document_id)
    finally:
        db.close()
