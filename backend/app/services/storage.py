"""Secure PDF validation and local persistent file storage utilities."""

from dataclasses import dataclass
import logging
from pathlib import Path
import re
import uuid

from fastapi import HTTPException, UploadFile, status

logger = logging.getLogger(__name__)

PDF_MAGIC_HEADER = b"%PDF-"
CHUNK_SIZE_BYTES = 64 * 1024
ALLOWED_MIME_TYPES = {"application/pdf"}
_UNSAFE_CONTROL_RE = re.compile(r"[\x00-\x1f\x7f]")


@dataclass(frozen=True)
class StoredPdfResult:
    """Details of a validated and persisted PDF file."""

    original_filename: str
    stored_filename: str
    storage_relative_path: str
    mime_type: str
    file_size_bytes: int
    absolute_path: Path


def validate_and_sanitize_filename(raw_filename: str | None) -> str:
    """Validate an uploaded filename for .pdf extension and path-traversal safety."""
    if not raw_filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A filename is required.",
        )

    cleaned = _UNSAFE_CONTROL_RE.sub("", raw_filename).strip()
    if (
        not cleaned
        or "/" in cleaned
        or "\\" in cleaned
        or ":" in cleaned
        or ".." in cleaned
        or cleaned in {".", ".."}
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or unsafe filename.",
        )

    if Path(cleaned).name != cleaned:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid filename path.",
        )

    if Path(cleaned).suffix.lower() != ".pdf":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only .pdf files are allowed.",
        )

    if len(cleaned) > 255:
        stem = Path(cleaned).stem[:250]
        cleaned = f"{stem}.pdf"

    return cleaned


def validate_mime_type(content_type: str | None) -> str:
    """Validate that the multipart content type is application/pdf."""
    normalized = (content_type or "").split(";", 1)[0].strip().lower()
    if normalized not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid MIME type. Expected application/pdf.",
        )
    return normalized


def resolve_stored_path(storage_root: Path, relative_path: str) -> Path:
    """Resolve a stored relative path and verify it stays strictly within storage_root."""
    root_resolved = storage_root.resolve()
    target_resolved = (root_resolved / relative_path).resolve()
    try:
        target_resolved.relative_to(root_resolved)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid file storage path.",
        ) from exc
    return target_resolved


async def save_validated_pdf(
    upload: UploadFile,
    scope_folder: str,
    storage_root: Path,
    max_size_bytes: int,
) -> StoredPdfResult:
    """Validate PDF metadata/signature/size and persist under a unique server filename."""
    original_filename = validate_and_sanitize_filename(upload.filename)
    mime_type = validate_mime_type(upload.content_type)

    target_dir = resolve_stored_path(storage_root, scope_folder)
    target_dir.mkdir(parents=True, exist_ok=True)

    stored_filename = f"{uuid.uuid4()}.pdf"
    relative_path = f"{scope_folder}/{stored_filename}"
    destination = resolve_stored_path(storage_root, relative_path)

    total_bytes = 0
    header_buffer = bytearray()

    try:
        with destination.open("wb") as output_file:
            while True:
                chunk = await upload.read(CHUNK_SIZE_BYTES)
                if not chunk:
                    break

                if len(header_buffer) < len(PDF_MAGIC_HEADER):
                    needed = len(PDF_MAGIC_HEADER) - len(header_buffer)
                    header_buffer.extend(chunk[:needed])
                    if (
                        len(header_buffer) == len(PDF_MAGIC_HEADER)
                        and bytes(header_buffer) != PDF_MAGIC_HEADER
                    ):
                        raise HTTPException(
                            status_code=status.HTTP_400_BAD_REQUEST,
                            detail="Invalid PDF file signature.",
                        )

                total_bytes += len(chunk)
                if total_bytes > max_size_bytes:
                    max_mb = max(1, max_size_bytes // (1024 * 1024))
                    raise HTTPException(
                        status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                        detail=f"PDF exceeds maximum allowed size of {max_mb} MB.",
                    )

                output_file.write(chunk)

        if total_bytes == 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded PDF file is empty.",
            )

        if bytes(header_buffer) != PDF_MAGIC_HEADER:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid PDF file signature.",
            )
    except HTTPException:
        safe_remove_file(destination)
        raise
    except OSError as exc:
        safe_remove_file(destination)
        logger.exception("Failed to write uploaded PDF to disk.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to store uploaded PDF file.",
        ) from exc

    return StoredPdfResult(
        original_filename=original_filename,
        stored_filename=stored_filename,
        storage_relative_path=relative_path,
        mime_type=mime_type,
        file_size_bytes=total_bytes,
        absolute_path=destination,
    )


def save_validated_local_pdf(
    *,
    source_path: Path,
    scope_folder: str,
    storage_root: Path,
    max_size_bytes: int,
) -> StoredPdfResult:
    """Validate and copy a local PDF into managed storage (used by central brochure loader)."""
    if not source_path.is_file():
        raise ValueError(f"PDF file not found: {source_path.name}")

    original_filename = validate_and_sanitize_filename(source_path.name)
    file_size = source_path.stat().st_size
    if file_size <= 0:
        raise ValueError(f"PDF file is empty: {original_filename}")
    if file_size > max_size_bytes:
        max_mb = max(1, max_size_bytes // (1024 * 1024))
        raise ValueError(f"PDF exceeds maximum allowed size of {max_mb} MB.")

    with source_path.open("rb") as src_file:
        header = src_file.read(len(PDF_MAGIC_HEADER))
        if header != PDF_MAGIC_HEADER:
            raise ValueError(f"Invalid PDF file signature for {original_filename}.")

    target_dir = resolve_stored_path(storage_root, scope_folder)
    target_dir.mkdir(parents=True, exist_ok=True)

    stored_filename = f"{uuid.uuid4()}.pdf"
    relative_path = f"{scope_folder}/{stored_filename}"
    destination = resolve_stored_path(storage_root, relative_path)

    with source_path.open("rb") as src_file, destination.open("wb") as dst_file:
        while True:
            buf = src_file.read(CHUNK_SIZE_BYTES)
            if not buf:
                break
            dst_file.write(buf)

    return StoredPdfResult(
        original_filename=original_filename,
        stored_filename=stored_filename,
        storage_relative_path=relative_path,
        mime_type="application/pdf",
        file_size_bytes=file_size,
        absolute_path=destination,
    )


def safe_remove_file(file_path: Path) -> bool:
    """Remove a file from disk if present."""
    try:
        file_path.unlink(missing_ok=True)
        return True
    except OSError:
        logger.exception("Failed to remove stored file: %s", file_path)
        raise
