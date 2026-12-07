"""Singleton SentenceTransformer embedding service (all-MiniLM-L6-v2, 384-d)."""

from functools import lru_cache
import threading

from sentence_transformers import SentenceTransformer

from app.core.config import get_settings

_model_lock = threading.Lock()


class EmbeddingGenerationError(RuntimeError):
    """Raised when embedding model loading, validation, or encoding fails."""


@lru_cache(maxsize=4)
def get_embedding_model(model_name: str) -> SentenceTransformer:
    """Load and cache the SentenceTransformer model once per process."""
    with _model_lock:
        try:
            try:
                return SentenceTransformer(model_name, local_files_only=True)
            except OSError:
                return SentenceTransformer(model_name)
        except Exception as exc:
            raise EmbeddingGenerationError(
                f"Failed to load embedding model '{model_name}': {exc}"
            ) from exc


def embed_texts(
    texts: list[str],
    model_name: str | None = None,
    expected_dimension: int | None = None,
) -> list[list[float]]:
    """Generate L2-normalized embeddings for non-empty text chunks and validate dimensions."""
    if not texts:
        return []

    cleaned_texts: list[str] = []
    for item in texts:
        cleaned = (item or "").strip()
        if not cleaned:
            raise EmbeddingGenerationError("Cannot generate embeddings for empty text.")
        cleaned_texts.append(cleaned)

    settings = get_settings()
    resolved_model_name = model_name or settings.embedding_model_name
    target_dim = expected_dimension or settings.embedding_dimension

    model = get_embedding_model(resolved_model_name)
    try:
        vectors = model.encode(
            cleaned_texts,
            convert_to_numpy=True,
            normalize_embeddings=True,
            show_progress_bar=False,
        )
    except Exception as exc:
        raise EmbeddingGenerationError(
            f"Failed to encode text embeddings: {exc}"
        ) from exc

    embeddings = [vector.tolist() for vector in vectors]
    for vec in embeddings:
        if len(vec) != target_dim:
            raise EmbeddingGenerationError(
                f"Expected {target_dim}-dimensional embeddings from {resolved_model_name}, "
                f"got {len(vec)}."
            )

    return embeddings


def embed_query(
    query: str,
    model_name: str | None = None,
    expected_dimension: int | None = None,
) -> list[float]:
    """Generate a single query embedding using the configured SentenceTransformer model."""
    cleaned = (query or "").strip()
    if not cleaned:
        raise EmbeddingGenerationError("Query text must not be empty.")

    vectors = embed_texts(
        [cleaned],
        model_name=model_name,
        expected_dimension=expected_dimension,
    )
    return vectors[0]
