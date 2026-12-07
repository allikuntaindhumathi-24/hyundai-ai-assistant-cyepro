/**
 * Showroom catalog mapping Hyundai models to optional 3D GLB assets
 * under frontend/public/models/ and studio fallback visuals under /vehicles/.
 */
export const VEHICLE_CATALOG = [
  {
    key: "Alcazar",
    name: "Hyundai Alcazar",
    category: "3-Row Family SUV",
    segment: "suv",
    image: "/vehicles/alcazar.jpg",
    modelPath: null,
    description:
      "Multi-row family SUV with 6- and 7-seater configurations, designed for long-distance touring comfort.",
    explorePrompt: "Explain the important features of Hyundai Alcazar.",
  },
  {
    key: "Creta",
    name: "Hyundai Creta",
    category: "Mid-Size SUV",
    segment: "suv",
    image: "/vehicles/creta.jpg",
    modelPath: null,
    description:
      "Flagship 5-seater mid-size SUV combining connected cabin technology with comprehensive active safety.",
    explorePrompt: "Explain the important features of Hyundai Creta.",
  },
  {
    key: "i20",
    name: "Hyundai i20",
    category: "Premium Hatchback",
    segment: "hatchback",
    image: "/vehicles/i20.jpg",
    modelPath: null,
    description:
      "Urban 5-door hatchback blending sporty proportions with connected infotainment and everyday agility.",
    explorePrompt: "Explain the important features of Hyundai i20.",
  },
  {
    key: "Aura",
    name: "Hyundai Aura",
    category: "Compact Sedan",
    segment: "sedan",
    image: "/vehicles/aura.jpg",
    modelPath: null,
    description:
      "Refined 4-door compact sedan tailored for balanced daily commuting and passenger comfort.",
    explorePrompt: "Explain the important features of Hyundai Aura.",
  },
  {
    key: "Venue",
    name: "Hyundai Venue",
    category: "Compact SUV",
    segment: "suv",
    image: "/vehicles/venue.jpg",
    modelPath: null,
    description:
      "Compact city-ready SUV delivering upright road visibility and modern connected convenience.",
    explorePrompt: "Explain the important features of Hyundai Venue.",
  },
  {
    key: "Exter",
    name: "Hyundai Exter",
    category: "Micro SUV",
    segment: "suv",
    image: "/vehicles/exter.jpg",
    modelPath: null,
    description:
      "Entry compact SUV crafted for urban versatility and agile city parking.",
    explorePrompt: "Explain the important features of Hyundai Exter.",
  },
  {
    key: "Verna",
    name: "Hyundai Verna",
    category: "Executive Sedan",
    segment: "sedan",
    image: "/vehicles/verna.jpg",
    modelPath: null,
    description:
      "Sleek fastback sedan pairing spacious rear cabin comfort with contemporary exterior styling.",
    explorePrompt: "Explain the important features of Hyundai Verna.",
  },
];

function normalizeModelLabel(label) {
  return String(label || "")
    .trim()
    .toLowerCase()
    .replace(/^hyundai\s+/i, "")
    .replace(/\s+/g, " ");
}

/**
 * Match completed documents belonging to a catalog vehicle key,
 * keeping distinct variants like Creta Electric or i20 N Line separate.
 */
export function matchDocumentsForVehicle(vehicleKey, documents = []) {
  const target = normalizeModelLabel(vehicleKey);
  if (!target) return [];

  return documents.filter((doc) => {
    if (doc?.status !== "Completed") return false;
    const normalized = normalizeModelLabel(doc.vehicle_model);
    if (normalized === target) return true;

    // Allow year-tagged labels such as "2025 Creta" without pulling "Creta Electric" into "Creta"
    const withoutYear = normalized.replace(/^(?:20\d{2})\s+/, "").trim();
    return withoutYear === target;
  });
}

/**
 * Return completed brochure models that sit outside the 7 core showcase cards.
 */
export function getExtraIndexedModels(documents = []) {
  const showcaseKeys = new Set(VEHICLE_CATALOG.map((v) => v.key.toLowerCase()));
  const byKey = new Map();

  for (const doc of documents) {
    if (doc?.status !== "Completed" || !doc.vehicle_model) continue;
    const raw = doc.vehicle_model.trim();
    const normalized = normalizeModelLabel(raw).replace(/^(?:20\d{2})\s+/, "").trim();
    if (showcaseKeys.has(normalized)) continue;

    const key = raw.toLowerCase();
    if (!byKey.has(key)) {
      byKey.set(key, {
        key: raw,
        name: raw.toLowerCase().startsWith("hyundai") ? raw : `Hyundai ${raw}`,
        documents: [],
      });
    }
    byKey.get(key).documents.push(doc);
  }

  return Array.from(byKey.values());
}
