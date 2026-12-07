"""ChromaDB PersistentClient vector store with strict user/global isolation."""

from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
import threading
from typing import Any

import chromadb

from app.services.chunker import DocumentChunk

_client_lock = threading.Lock()


@dataclass(frozen=True)
class RetrievedChunk:
    """Single retrieved vector chunk with full provenance and cosine similarity."""

    chunk_id: str
    document_id: str
    user_id: str
    filename: str
    vehicle_model: str
    page_number: int
    chunk_index: int
    text: str
    distance: float
    similarity: float
    visibility: str = "private"


@lru_cache(maxsize=4)
def _cached_persistent_client(resolved_path_str: str) -> chromadb.ClientAPI:
    with _client_lock:
        return chromadb.PersistentClient(path=resolved_path_str)


def get_chroma_client(chroma_dir: Path) -> chromadb.ClientAPI:
    """Return a cached ChromaDB PersistentClient rooted at chroma_dir."""
    resolved = chroma_dir.resolve()
    resolved.mkdir(parents=True, exist_ok=True)
    return _cached_persistent_client(str(resolved))


def get_knowledge_collection(chroma_dir: Path, collection_name: str) -> Any:
    """Return or create the ChromaDB collection configured with cosine distance."""
    client = get_chroma_client(chroma_dir)
    return client.get_or_create_collection(
        name=collection_name,
        metadata={"hnsw:space": "cosine"},
    )


def upsert_document_chunks(
    *,
    chunks: list[DocumentChunk],
    embeddings: list[list[float]],
    chroma_dir: Path,
    collection_name: str,
) -> int:
    """Idempotently replace and store one document's chunks and embeddings in ChromaDB."""
    if not chunks:
        raise ValueError("Cannot index an empty chunk list.")
    if len(chunks) != len(embeddings):
        raise ValueError("Chunk count does not match embedding count.")

    doc_ids = {chunk.document_id for chunk in chunks}
    if len(doc_ids) != 1:
        raise ValueError("All chunks in an upsert batch must belong to the same document.")

    document_id = chunks[0].document_id
    collection = get_knowledge_collection(chroma_dir, collection_name)

    # Clear prior vectors for this document so retries never leave duplicate/stale chunks.
    collection.delete(where={"document_id": document_id})

    collection.upsert(
        ids=[chunk.chunk_id for chunk in chunks],
        embeddings=embeddings,
        documents=[chunk.text for chunk in chunks],
        metadatas=[
            {
                "document_id": chunk.document_id,
                "user_id": chunk.user_id,
                "visibility": chunk.visibility,
                "filename": chunk.filename,
                "vehicle_model": chunk.vehicle_model,
                "page_number": chunk.page_number,
                "chunk_index": chunk.chunk_index,
            }
            for chunk in chunks
        ],
    )
    return len(chunks)


def delete_document_chunks(
    *,
    document_id: str,
    chroma_dir: Path,
    collection_name: str,
) -> None:
    """Delete all ChromaDB chunks associated with a document."""
    collection = get_knowledge_collection(chroma_dir, collection_name)
    collection.delete(where={"document_id": document_id})


def get_document_chunk_ids(
    *,
    document_id: str,
    chroma_dir: Path,
    collection_name: str,
) -> list[str]:
    """Return stored ChromaDB chunk IDs for a given document_id."""
    collection = get_knowledge_collection(chroma_dir, collection_name)
    result = collection.get(where={"document_id": document_id}, include=[])
    return list(result.get("ids") or [])


def query_accessible_chunks(
    *,
    query_embedding: list[float],
    user_id: str,
    chroma_dir: Path,
    collection_name: str,
    top_k: int = 5,
    vehicle_model: str | None = None,
    vehicle_models: list[str] | None = None,
    allowed_document_ids: set[str] | None = None,
) -> list[RetrievedChunk]:
    """Retrieve chunks visible to user_id (global central brochures + own private chunks)."""
    if top_k <= 0:
        return []
    if not user_id or not str(user_id).strip():
        raise ValueError("Authenticated user_id is required for retrieval.")

    collection = get_knowledge_collection(chroma_dir, collection_name)
    total_count = collection.count()
    if total_count == 0:
        return []

    access_filter: dict[str, Any] = {
        "$or": [
            {"visibility": "global"},
            {"user_id": str(user_id)},
        ]
    }

    cleaned_models = [m.strip() for m in (vehicle_models or []) if m and m.strip()]
    if (
        vehicle_model
        and vehicle_model.strip()
        and vehicle_model.strip() not in cleaned_models
    ):
        cleaned_models.append(vehicle_model.strip())

    where_filter: dict[str, Any]
    if len(cleaned_models) == 1:
        where_filter = {
            "$and": [
                access_filter,
                {"vehicle_model": cleaned_models[0]},
            ]
        }
    elif len(cleaned_models) > 1:
        where_filter = {
            "$and": [
                access_filter,
                {"vehicle_model": {"$in": cleaned_models}},
            ]
        }
    else:
        where_filter = access_filter

    n_results = min(
        top_k if allowed_document_ids is None else max(top_k * 3, top_k),
        total_count,
    )
    results = collection.query(
        query_embeddings=[query_embedding],
        n_results=n_results,
        where=where_filter,
        include=["documents", "metadatas", "distances"],
    )

    ids_list = (results.get("ids") or [[]])[0]
    docs_list = (results.get("documents") or [[]])[0]
    metas_list = (results.get("metadatas") or [[]])[0]
    dists_list = (results.get("distances") or [[]])[0]

    retrieved: list[RetrievedChunk] = []
    for chunk_id, text, meta, dist in zip(ids_list, docs_list, metas_list, dists_list):
        doc_id = str(meta["document_id"])
        if allowed_document_ids is not None and doc_id not in allowed_document_ids:
            continue
        distance_val = float(dist)
        similarity_val = max(0.0, 1.0 - distance_val)
        retrieved.append(
            RetrievedChunk(
                chunk_id=str(chunk_id),
                document_id=doc_id,
                user_id=str(meta["user_id"]),
                visibility=str(meta.get("visibility", "private")),
                filename=str(meta["filename"]),
                vehicle_model=str(meta["vehicle_model"]),
                page_number=int(meta["page_number"]),
                chunk_index=int(meta["chunk_index"]),
                text=str(text),
                distance=round(distance_val, 6),
                similarity=round(similarity_val, 6),
            )
        )
        if len(retrieved) >= top_k:
            break

    return retrieved
