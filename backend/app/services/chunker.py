"""Overlapping token-aware text chunker reading page-level extracted text."""

from dataclasses import dataclass
import re
from typing import Sequence

from app.models.document import Document, DocumentPage

_TOKEN_RE = re.compile(r"\S+")


@dataclass(frozen=True)
class DocumentChunk:
    """Single text chunk derived from one DocumentPage with full provenance metadata."""

    chunk_id: str
    document_id: str
    user_id: str
    filename: str
    vehicle_model: str
    page_number: int
    chunk_index: int
    text: str
    token_count: int
    visibility: str = "private"


def split_text_with_overlap(
    text: str,
    chunk_size_tokens: int = 800,
    overlap_tokens: int = 150,
) -> list[tuple[str, int]]:
    """Split text into overlapping windows targeting chunk_size_tokens."""
    if chunk_size_tokens <= 0:
        raise ValueError("chunk_size_tokens must be positive.")
    if overlap_tokens < 0 or overlap_tokens >= chunk_size_tokens:
        raise ValueError("overlap_tokens must be >= 0 and < chunk_size_tokens.")

    tokens = _TOKEN_RE.findall(text)
    if not tokens:
        return []

    if len(tokens) <= chunk_size_tokens:
        joined = " ".join(tokens).strip()
        return [(joined, len(tokens))] if joined else []

    step = chunk_size_tokens - overlap_tokens
    windows: list[tuple[str, int]] = []
    start = 0

    while start < len(tokens):
        end = min(start + chunk_size_tokens, len(tokens))
        slice_tokens = tokens[start:end]
        chunk_text = " ".join(slice_tokens).strip()
        if chunk_text:
            windows.append((chunk_text, len(slice_tokens)))
        if end >= len(tokens):
            break
        start += step

    return windows


def chunk_document_pages(
    *,
    document: Document,
    pages: Sequence[DocumentPage],
    chunk_size_tokens: int = 800,
    chunk_overlap_tokens: int = 150,
) -> list[DocumentChunk]:
    """Chunk a single document's DocumentPage rows without ever mixing documents/users."""
    doc_id_str = str(document.id)
    # Central (global) brochures have user_id=None; store "" so user_id filters never collide.
    owner_id_str = str(document.user_id) if document.user_id is not None else ""
    visibility_str = document.visibility.value

    chunks: list[DocumentChunk] = []
    chunk_index = 0

    for page in sorted(pages, key=lambda p: p.page_number):
        if page.document_id != document.id:
            raise ValueError("Cannot mix pages from different documents into one chunk batch.")

        windows = split_text_with_overlap(
            page.text_content,
            chunk_size_tokens=chunk_size_tokens,
            overlap_tokens=chunk_overlap_tokens,
        )
        for chunk_text, token_count in windows:
            if not chunk_text:
                continue
            stable_id = f"{doc_id_str}_p{page.page_number}_c{chunk_index}"
            chunks.append(
                DocumentChunk(
                    chunk_id=stable_id,
                    document_id=doc_id_str,
                    user_id=owner_id_str,
                    filename=document.original_filename,
                    vehicle_model=document.vehicle_model,
                    page_number=page.page_number,
                    chunk_index=chunk_index,
                    text=chunk_text,
                    token_count=token_count,
                    visibility=visibility_str,
                )
            )
            chunk_index += 1

    return chunks
