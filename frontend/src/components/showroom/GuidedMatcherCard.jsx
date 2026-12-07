import { useState } from "react";
import { ArrowRight, Compass, ShieldCheck, Users } from "lucide-react";

const SEATING_OPTIONS = [
  { id: "5-seater", label: "5-Seater" },
  { id: "6-7-seater", label: "6 / 7-Seater" },
];

const DRIVING_OPTIONS = [
  { id: "city", label: "City Commute" },
  { id: "highway", label: "Highway Touring" },
  { id: "mixed", label: "Mixed Daily" },
];

const PRIORITY_OPTIONS = [
  { id: "safety", label: "Safety & ADAS" },
  { id: "comfort", label: "Cabin & Comfort" },
  { id: "performance", label: "Powertrain" },
  { id: "value", label: "Practical Value" },
];

export default function GuidedMatcherCard({ onLaunchMatcher }) {
  const [seating, setSeating] = useState("5-seater");
  const [driving, setDriving] = useState("mixed");
  const [priority, setPriority] = useState("safety");

  function handleMatchSubmit() {
    const seatingDesc =
      seating === "6-7-seater" ? "6 or 7 seats for a larger family" : "5-seater cabin";
    const drivingDesc =
      driving === "city"
        ? "daily city driving"
        : driving === "highway"
          ? "long-distance highway touring"
          : "mixed city and highway driving";
    const priorityDesc =
      priority === "safety"
        ? "active safety and ADAS"
        : priority === "comfort"
          ? "interior comfort and technology"
          : priority === "performance"
            ? "engine performance and transmission options"
            : "everyday practicality and value";

    const prompt = `Recommend the best Hyundai vehicle for a buyer needing a ${seatingDesc}, primarily for ${drivingDesc}, with top priority on ${priorityDesc}. Base your answer strictly on the uploaded brochures.`;
    onLaunchMatcher({ prompt });
  }

  return (
    <div className="flex h-full flex-col justify-between rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-2xs">
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF7ED] px-2.5 py-1 text-[11px] font-semibold text-[#C2410C]">
            <Compass className="h-3.5 w-3.5 text-[#F97316]" />
            Guided Vehicle Match
          </span>
          <span className="font-mono text-[10px] text-[#6B7280]">3-STEP PROMPT</span>
        </div>

        <h3 className="mt-3 font-display text-lg font-bold text-[#111827]">
          Tailor your AI recommendation
        </h3>
        <p className="mt-1 text-xs text-[#6B7280]">
          Select your needs below to launch AI Studio with a grounded brochure query.
        </p>

        <div className="mt-4 space-y-3.5">
          <div>
            <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-[#374151] uppercase">
              <Users className="h-3.5 w-3.5 text-[#2563EB]" />
              Seating Capacity
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SEATING_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSeating(opt.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    seating === opt.id
                      ? "bg-[#181B23] text-white"
                      : "border border-[#E5E7EB] bg-[#F3F4F6] text-[#374151] hover:border-[#2563EB]/40"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-[11px] font-semibold tracking-wider text-[#374151] uppercase">
              Primary Use
            </p>
            <div className="flex flex-wrap gap-1.5">
              {DRIVING_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDriving(opt.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    driving === opt.id
                      ? "bg-[#2563EB] text-white"
                      : "border border-[#E5E7EB] bg-[#F3F4F6] text-[#374151] hover:border-[#2563EB]/40"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-[#374151] uppercase">
              <ShieldCheck className="h-3.5 w-3.5 text-[#F97316]" />
              Top Priority
            </p>
            <div className="flex flex-wrap gap-1.5">
              {PRIORITY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPriority(opt.id)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    priority === opt.id
                      ? "bg-[#FFF7ED] text-[#C2410C] ring-1 ring-[#F97316]"
                      : "border border-[#E5E7EB] bg-[#F3F4F6] text-[#374151] hover:border-[#F97316]/40"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={handleMatchSubmit}
        className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#F97316] px-4 py-2.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#EA580C]"
      >
        <span>Find My Hyundai Match</span>
        <ArrowRight className="h-4 w-4" />
      </button>
    </div>
  );
}
