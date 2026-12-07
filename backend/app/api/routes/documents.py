"""User-scoped PDF document routes (private CRUD + read-only central brochures)."""

import uuid

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    Form,
    UploadFile,
    status,
)
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session, sessionmaker

from app.api.deps import get_current_user
from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models.user import User
from app.schemas.document import (
    DocumentDeleteResponse,
    DocumentListResponse,
    DocumentResponse,
)
from app.services.document_ops import (
    build_document_download_response,
    create_private_document_upload,
    delete_private_document_and_artifacts,
    prepare_private_document_retry,
)
from app.services.document_processing import process_document_background
from app.services.ownership import (
    get_accessible_document_for_user,
    get_modifiable_private_document_for_user,
    list_published_central_documents,
    list_user_private_documents,
)

router = APIRouter(prefix="/api/documents", tags=["Documents"])


def _session_factory_from_db(db: Session) -> sessionmaker[Session]:
    """Bind background extraction sessions to the active DB engine (supports tests)."""
    return sessionmaker(
        bind=db.get_bind(),
        autocommit=False,
        autoflush=False,
        expire_on_commit=False,
        class_=Session,
    )


@router.post(
    "/upload",
    response_model=DocumentResponse,
    status_code=status.HTTP_201_CREATED,
)
async def upload_private_document(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    vehicle_model: str = Form(..., min_length=2, max_length=120),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DocumentResponse:
    """Validate, store, and queue background PyMuPDF extraction for a private PDF."""
    document = await create_private_document_upload(
        file=file,
        vehicle_model=vehicle_model,
        owner_user_id=current_user.id,
        db=db,
        settings=settings,
    )
    background_tasks.add_task(
        process_document_background,
        document_id=document.id,
        session_factory=_session_factory_from_db(db),
        settings=settings,
    )
    return DocumentResponse.model_validate(document)


@router.get("/central", response_model=DocumentListResponse)
def list_central_documents(
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DocumentListResponse:
    """List completed central Hyundai brochures (read-only for all authenticated users)."""
    documents = list_published_central_documents(db)
    return DocumentListResponse(
        items=[DocumentResponse.model_validate(doc) for doc in documents],
        total=len(documents),
    )


@router.get("", response_model=DocumentListResponse)
def list_private_documents(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DocumentListResponse:
    """List private PDF documents owned by the authenticated user."""
    documents = list_user_private_documents(db, current_user.id)
    return DocumentListResponse(
        items=[DocumentResponse.model_validate(doc) for doc in documents],
        total=len(documents),
    )


@router.get("/{document_id}", response_model=DocumentResponse)
def get_document_metadata(
    document_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DocumentResponse:
    """Return metadata for an owned private document or published central brochure."""
    document = get_accessible_document_for_user(db, document_id, current_user.id)
    return DocumentResponse.model_validate(document)


@router.get("/{document_id}/download")
def download_document(
    document_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> FileResponse:
    """Download an owned private PDF or a published central brochure."""
    document = get_accessible_document_for_user(db, document_id, current_user.id)
    return build_document_download_response(document=document, settings=settings)


@router.post("/{document_id}/retry", response_model=DocumentResponse)
def retry_private_document(
    document_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DocumentResponse:
    """Re-queue PyMuPDF extraction on an owned private PDF document."""
    document = get_modifiable_private_document_for_user(
        db, document_id, current_user.id
    )
    updated = prepare_private_document_retry(
        document=document, db=db, settings=settings
    )
    background_tasks.add_task(
        process_document_background,
        document_id=updated.id,
        session_factory=_session_factory_from_db(db),
        settings=settings,
    )
    return DocumentResponse.model_validate(updated)


@router.delete("/{document_id}", response_model=DocumentDeleteResponse)
def delete_private_document(
    document_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DocumentDeleteResponse:
    """Delete an owned private PDF document and its extracted pages."""
    document = get_modifiable_private_document_for_user(
        db, document_id, current_user.id
    )
    return delete_private_document_and_artifacts(
        document=document, db=db, settings=settings
    )
