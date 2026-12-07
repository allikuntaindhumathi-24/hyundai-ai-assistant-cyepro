"""Query intent classification and Hyundai vehicle/variant entity extraction."""

from dataclasses import dataclass, field
from enum import Enum
import re


class QueryIntent(str, Enum):
    """Supported conversational intent categories for Hyundai brochures."""

    GENERAL_QA = "general_qa"
    VEHICLE_COMPARISON = "vehicle_comparison"
    VARIANT_COMPARISON = "variant_comparison"
    RECOMMENDATION = "recommendation"


KNOWN_HYUNDAI_MODELS: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("Alcazar", (r"\balcazar\b",)),
    ("Creta Electric", (r"\bcreta\s+electric\b", r"\bcreta\s+ev\b")),
    ("Creta N Line", (r"\bcreta\s+n\s*line\b",)),
    ("Creta", (r"\bcreta\b",)),
    ("Venue N Line", (r"\bvenue\s+n\s*line\b",)),
    ("Venue", (r"\bvenue\b",)),
    ("Exter", (r"\bexter\b",)),
    ("i20 N Line", (r"\bi20\s+n\s*line\b",)),
    ("i20", (r"\bi20\b",)),
    ("Grand i10 Nios", (r"\bgrand\s*i10\s*nios\b", r"\bi10\s*nios\b", r"\bnios\b")),
    ("Aura", (r"\baura\b",)),
    ("Verna", (r"\bverna\b",)),
    ("Tucson", (r"\btucson\b",)),
    ("Ioniq 5", (r"\bioniq\s*5\b", r"\bioniq5\b")),
    ("Ioniq 6", (r"\bioniq\s*6\b", r"\bioniq6\b")),
    ("Kona Electric", (r"\bkona\b",)),
)

KNOWN_VARIANT_NAMES: tuple[str, ...] = (
    "Executive",
    "Prestige",
    "Platinum",
    "Signature",
    "Knight",
    "Adventure",
    "Era",
    "Magna",
    "Asta",
    "Sportz",
    "SX",
    "SX(O)",
    "EX",
    "N6",
    "N8",
    "N10",
    "S",
    "E",
)

_COMPARISON_CUES = re.compile(
    r"\b(compare|comparison|versus|vs\.?|difference|differences|better|between)\b",
    re.IGNORECASE,
)
_VARIANT_CUES = re.compile(
    r"\b(variant|variants|trim|trims|grade|grades)\b",
    re.IGNORECASE,
)
_RECOMMENDATION_CUES = re.compile(
    r"\b(recommend|recommendation|suggest|suitable|which\s+hyundai|which\s+car|best\s+for|should\s+i\s+buy|looking\s+for)\b",
    re.IGNORECASE,
)


@dataclass(frozen=True, slots=True)
class QueryPlan:
    """Structured analysis of a user question to guide vector retrieval and prompting."""

    intent: QueryIntent
    vehicle_models: list[str] = field(default_factory=list)
    variant_names: list[str] = field(default_factory=list)
    explicit_vehicle_filter: str | None = None


def extract_hyundai_models(text: str) -> list[str]:
    """Detect distinct Hyundai model names mentioned in order of appearance."""
    matches: list[tuple[int, str]] = []
    occupied_spans: list[tuple[int, int]] = []

    for canonical_name, patterns in KNOWN_HYUNDAI_MODELS:
        for pattern in patterns:
            for found in re.finditer(pattern, text, re.IGNORECASE):
                start, end = found.span()
                if any(not (end <= s or start >= e) for s, e in occupied_spans):
                    continue
                occupied_spans.append((start, end))
                matches.append((start, canonical_name))
                break

    matches.sort(key=lambda item: item[0])
    ordered_unique: list[str] = []
    for _, name in matches:
        if name not in ordered_unique:
            ordered_unique.append(name)
    return ordered_unique


def extract_variant_names(text: str) -> list[str]:
    """Extract Hyundai trim/variant names referenced in the user question."""
    found_variants: list[str] = []
    for variant in KNOWN_VARIANT_NAMES:
        escaped = re.escape(variant)
        if re.search(rf"(?<!\w){escaped}(?!\w)", text, re.IGNORECASE):
            found_variants.append(variant)
    return found_variants


def analyze_user_query(
    question: str,
    *,
    explicit_vehicle_model: str | None = None,
) -> QueryPlan:
    """Classify query intent and extract target vehicle models and variants."""
    models = extract_hyundai_models(question)
    if explicit_vehicle_model:
        cleaned = explicit_vehicle_model.strip()
        if cleaned and cleaned not in models:
            models.append(cleaned)

    variants = extract_variant_names(question)
    has_compare = bool(_COMPARISON_CUES.search(question))
    has_variant_cue = bool(_VARIANT_CUES.search(question))
    has_recommendation = bool(_RECOMMENDATION_CUES.search(question))

    if has_compare and len(models) >= 2:
        intent = QueryIntent.VEHICLE_COMPARISON
    elif (has_compare and has_variant_cue) or len(variants) >= 2 or (has_variant_cue and len(models) == 1):
        intent = QueryIntent.VARIANT_COMPARISON
    elif has_recommendation and len(models) <= 1:
        intent = QueryIntent.RECOMMENDATION
    elif has_compare and len(models) == 1 and has_variant_cue:
        intent = QueryIntent.VARIANT_COMPARISON
    elif has_compare and len(models) == 1:
        intent = QueryIntent.VEHICLE_COMPARISON
    else:
        intent = QueryIntent.GENERAL_QA

    scoped_filter: str | None = None
    if explicit_vehicle_model and len(models) <= 1:
        scoped_filter = explicit_vehicle_model.strip() or None
    elif len(models) == 1 and intent in {QueryIntent.GENERAL_QA, QueryIntent.VARIANT_COMPARISON}:
        scoped_filter = models[0]

    return QueryPlan(
        intent=intent,
        vehicle_models=models,
        variant_names=variants,
        explicit_vehicle_filter=scoped_filter,
    )
