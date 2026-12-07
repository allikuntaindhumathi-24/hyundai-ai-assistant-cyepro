"""Document-isolated RAG retrieval built on top of embeddings and ChromaDB services."""

from dataclasses import dataclass, field
import hashlib
from pathlib import Path
import re

from app.services.embeddings import embed_query
from app.services.query_planner import QueryIntent, QueryPlan
from app.services.vector_store import RetrievedChunk, query_accessible_chunks

_ASPECT_KEYWORDS: tuple[tuple[str, str], ...] = (
    ("powertrain", "engine transmission power torque fuel battery range mileage gearbox"),
    ("dimensions", "dimensions wheelbase boot space seating capacity ground clearance"),
    ("safety", "safety airbags adas abs esc braking camera sensors"),
    ("features", "features infotainment sunroof display speaker ventilated seats"),
)

_WHITESPACE_RE = re.compile(r"\s+")


@dataclass(slots=True)
class VehicleEvidenceBundle:
    """Grouped chunks retrieved for a single Hyundai model or variant."""

    label: str
    chunks: list[RetrievedChunk] = field(default_factory=list)


@dataclass(slots=True)
class RetrievalResult:
    """Deduped, access-verified chunks ready for context assembly and prompt construction."""

    chunks: list[RetrievedChunk]
    vehicle_bundles: list[VehicleEvidenceBundle] = field(default_factory=list)
    variant_bundles: list[VehicleEvidenceBundle] = field(default_factory=list)
    missing_vehicle_models: list[str] = field(default_factory=list)


def _content_fingerprint(chunk: RetrievedChunk) -> str:
    """Hash normalized chunk text to collapse identical excerpts across duplicate uploads."""
    normalized = _WHITESPACE_RE.sub(" ", chunk.text).strip().lower()
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def _dedupe_chunks(chunks: list[RetrievedChunk]) -> list[RetrievedChunk]:
    """Deduplicate chunks by chunk_id and text fingerprint, preferring global brochures and higher similarity."""
    by_chunk_id: dict[str, RetrievedChunk] = {}
    for chunk in chunks:
        existing = by_chunk_id.get(chunk.chunk_id)
        if existing is None or chunk.similarity > existing.similarity:
            by_chunk_id[chunk.chunk_id] = chunk

    by_fingerprint: dict[str, RetrievedChunk] = {}
    for chunk in by_chunk_id.values():
        fp = _content_fingerprint(chunk)
        existing = by_fingerprint.get(fp)
        if existing is None:
            by_fingerprint[fp] = chunk
            continue
        # Prefer central/global official brochure copies when text is identical
        if chunk.visibility == "global" and existing.visibility != "global":
            by_fingerprint[fp] = chunk
        elif chunk.visibility == existing.visibility and chunk.similarity > existing.similarity:
            by_fingerprint[fp] = chunk

    ordered = sorted(
        by_fingerprint.values(),
        key=lambda item: (item.similarity, 1 if item.visibility == "global" else 0),
        reverse=True,
    )
    return ordered


def _query_for_text(
    *,
    query_text: str,
    user_id: str,
    chroma_dir: Path,
    collection_name: str,
    allowed_document_ids: set[str],
    top_k: int,
    embedding_model_name: str | None = None,
    embedding_dimension: int | None = None,
    vehicle_model: str | None = None,
) -> list[RetrievedChunk]:
    """Embed a query string and run access-filtered ChromaDB similarity retrieval."""
    query_vector = embed_query(
        query_text,
        model_name=embedding_model_name,
        expected_dimension=embedding_dimension,
    )
    return query_accessible_chunks(
        query_embedding=query_vector,
        user_id=user_id,
        chroma_dir=chroma_dir,
        collection_name=collection_name,
        top_k=top_k,
        vehicle_model=vehicle_model,
        allowed_document_ids=allowed_document_ids,
    )


def retrieve_evidence(
    *,
    question: str,
    plan: QueryPlan,
    user_id: str,
    chroma_dir: Path,
    collection_name: str,
    allowed_document_ids: set[str],
    available_vehicle_models: set[str],
    top_k: int = 5,
    embedding_model_name: str | None = None,
    embedding_dimension: int | None = None,
) -> RetrievalResult:
    """Retrieve and balance knowledge-base chunks for general Q&A, comparisons, or recommendations."""
    if not allowed_document_ids:
        return RetrievalResult(chunks=[])

    effective_top_k = max(top_k, 4)
    available_by_lower = {
        model.strip().lower(): model.strip()
        for model in available_vehicle_models
        if model and model.strip()
    }

    if plan.intent == QueryIntent.VEHICLE_COMPARISON and len(plan.vehicle_models) >= 2:
        bundles: list[VehicleEvidenceBundle] = []
        combined: list[RetrievedChunk] = []
        missing_models: list[str] = []
        per_model_k = max(3, min(effective_top_k, 5))

        for model_name in plan.vehicle_models[:4]:
            matched_chunks: list[RetrievedChunk] = []
            canonical_available = available_by_lower.get(model_name.lower())
            sub_queries = [f"{question} {model_name}"] + [
                f"{model_name} {keywords}" for _, keywords in _ASPECT_KEYWORDS[:2]
            ]

            if canonical_available:
                for sub_query in sub_queries:
                    hits = _query_for_text(
                        query_text=sub_query,
                        user_id=user_id,
                        chroma_dir=chroma_dir,
                        collection_name=collection_name,
                        allowed_document_ids=allowed_document_ids,
                        top_k=per_model_k,
                        embedding_model_name=embedding_model_name,
                        embedding_dimension=embedding_dimension,
                        vehicle_model=canonical_available,
                    )
                    matched_chunks.extend(hits)
            else:
                # Check unscoped brochures (e.g. multi-model brochures) only keeping chunks naming the model
                needle = model_name.lower()
                for sub_query in sub_queries[:2]:
                    hits = _query_for_text(
                        query_text=sub_query,
                        user_id=user_id,
                        chroma_dir=chroma_dir,
                        collection_name=collection_name,
                        allowed_document_ids=allowed_document_ids,
                        top_k=per_model_k,
                        embedding_model_name=embedding_model_name,
                        embedding_dimension=embedding_dimension,
                        vehicle_model=None,
                    )
                    for hit in hits:
                        haystack = f"{hit.vehicle_model} {hit.filename} {hit.text}".lower()
                        if needle in haystack:
                            matched_chunks.append(hit)

            deduped_model = _dedupe_chunks(matched_chunks)[:per_model_k]
            if not deduped_model:
                missing_models.append(model_name)
            bundles.append(VehicleEvidenceBundle(label=model_name, chunks=deduped_model))
            combined.extend(deduped_model)

        final_chunks = _dedupe_chunks(combined)
        return RetrievalResult(
            chunks=final_chunks,
            vehicle_bundles=bundles,
            missing_vehicle_models=missing_models,
        )

    if plan.intent == QueryIntent.VARIANT_COMPARISON:
        scoped_filter = (
            available_by_lower.get(plan.explicit_vehicle_filter.lower())
            if plan.explicit_vehicle_filter
            else None
        )
        all_hits: list[RetrievedChunk] = _query_for_text(
            query_text=question,
            user_id=user_id,
            chroma_dir=chroma_dir,
            collection_name=collection_name,
            allowed_document_ids=allowed_document_ids,
            top_k=max(effective_top_k, 6),
            embedding_model_name=embedding_model_name,
            embedding_dimension=embedding_dimension,
            vehicle_model=scoped_filter,
        )
        variant_bundles: list[VehicleEvidenceBundle] = []
        for variant_name in plan.variant_names[:4]:
            variant_query = (
                f"{plan.vehicle_models[0]} {variant_name} features engine price specs"
                if plan.vehicle_models
                else f"{variant_name} {question}"
            )
            variant_hits = _query_for_text(
                query_text=variant_query,
                user_id=user_id,
                chroma_dir=chroma_dir,
                collection_name=collection_name,
                allowed_document_ids=allowed_document_ids,
                top_k=3,
                embedding_model_name=embedding_model_name,
                embedding_dimension=embedding_dimension,
                vehicle_model=scoped_filter,
            )
            deduped_variant = _dedupe_chunks(variant_hits)[:3]
            variant_bundles.append(VehicleEvidenceBundle(label=variant_name, chunks=deduped_variant))
            all_hits.extend(deduped_variant)

        final_chunks = _dedupe_chunks(all_hits)[: max(effective_top_k + 3, 8)]
        return RetrievalResult(chunks=final_chunks, variant_bundles=variant_bundles)

    if plan.intent == QueryIntent.RECOMMENDATION:
        candidate_hits = _query_for_text(
            query_text=question,
            user_id=user_id,
            chroma_dir=chroma_dir,
            collection_name=collection_name,
            allowed_document_ids=allowed_document_ids,
            top_k=max(effective_top_k + 3, 8),
            embedding_model_name=embedding_model_name,
            embedding_dimension=embedding_dimension,
            vehicle_model=None,
        )
        deduped = _dedupe_chunks(candidate_hits)[: max(effective_top_k + 3, 8)]
        return RetrievalResult(chunks=deduped)

    # Standard GENERAL_QA retrieval
    scoped_filter = (
        available_by_lower.get(plan.explicit_vehicle_filter.lower())
        if plan.explicit_vehicle_filter
        else None
    )
    hits = _query_for_text(
        query_text=question,
        user_id=user_id,
        chroma_dir=chroma_dir,
        collection_name=collection_name,
        allowed_document_ids=allowed_document_ids,
        top_k=effective_top_k,
        embedding_model_name=embedding_model_name,
        embedding_dimension=embedding_dimension,
        vehicle_model=scoped_filter,
    )
    # Broaden without vehicle_model filter if explicit/detected model matched zero docs in Chroma metadata
    if not hits and scoped_filter is not None:
        hits = _query_for_text(
            query_text=question,
            user_id=user_id,
            chroma_dir=chroma_dir,
            collection_name=collection_name,
            allowed_document_ids=allowed_document_ids,
            top_k=effective_top_k,
            embedding_model_name=embedding_model_name,
            embedding_dimension=embedding_dimension,
            vehicle_model=None,
        )

    return RetrievalResult(chunks=_dedupe_chunks(hits)[:effective_top_k])
