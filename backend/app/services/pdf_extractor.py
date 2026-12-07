"""Page-by-page PDF text and metadata extraction using PyMuPDF (fitz)."""

from dataclasses import dataclass
from pathlib import Path
import re

import pymupdf as fitz

_MULTI_NEWLINE_RE = re.compile(r"\n{3,}")
_HORIZONTAL_SPACE_RE = re.compile(r"[ \t\f\v]+")


class PdfExtractionError(Exception):
    """Raised when a PDF cannot be parsed or contains no selectable text."""


@dataclass(frozen=True)
class ExtractedPage:
    """Extracted text for a single PDF page (1-based page numbering)."""

    page_number: int
    text: str


@dataclass(frozen=True)
class ExtractedPdfDocument:
    """Extracted page-level content, counts, and metadata for a PDF."""

    pages: list[ExtractedPage]
    total_pages: int
    empty_pages: int
    metadata: dict[str, str]


def _normalize_page_text(raw_text: str) -> str:
    """Clean control characters and excessive whitespace while preserving line breaks."""
    cleaned = raw_text.replace("\x00", "").replace("\r\n", "\n").replace("\r", "\n")
    lines = [_HORIZONTAL_SPACE_RE.sub(" ", line).strip() for line in cleaned.split("\n")]
    joined = "\n".join(lines).strip()
    return _MULTI_NEWLINE_RE.sub("\n\n", joined)


def extract_pdf_pages(pdf_path: Path) -> ExtractedPdfDocument:
    """Extract text page-by-page, document metadata, and page counts using PyMuPDF."""
    if not pdf_path.is_file():
        raise PdfExtractionError("Stored PDF file could not be found.")

    try:
        doc = fitz.open(pdf_path)
    except Exception as exc:
        raise PdfExtractionError(
            "PDF file is corrupted or cannot be opened for text extraction."
        ) from exc

    try:
        if doc.is_encrypted:
            raise PdfExtractionError(
                "PDF is password-protected or encrypted and cannot be processed."
            )

        total_pages = len(doc)
        if total_pages == 0:
            raise PdfExtractionError("PDF contains zero pages.")

        raw_meta = doc.metadata or {}
        pdf_metadata = {
            str(key): str(val).strip()
            for key, val in raw_meta.items()
            if val is not None and str(val).strip()
        }

        extracted_pages: list[ExtractedPage] = []
        empty_pages = 0

        for page_index in range(total_pages):
            page = doc.load_page(page_index)
            normalized = _normalize_page_text(page.get_text("text") or "")
            if not normalized:
                empty_pages += 1
                continue
            extracted_pages.append(
                ExtractedPage(page_number=page_index + 1, text=normalized)
            )
    except PdfExtractionError:
        raise
    except Exception as exc:
        raise PdfExtractionError(
            "PDF content appears corrupted and could not be extracted."
        ) from exc
    finally:
        doc.close()

    if not extracted_pages:
        raise PdfExtractionError(
            "No selectable text could be extracted from this PDF. "
            "It appears to be an image-only or scanned document."
        )

    return ExtractedPdfDocument(
        pages=extracted_pages,
        total_pages=total_pages,
        empty_pages=empty_pages,
        metadata=pdf_metadata,
    )
