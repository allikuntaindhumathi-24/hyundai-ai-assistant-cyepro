import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Eye,
  GitCompareArrows,
  Globe,
  Layers,
  Lock,
  MessageSquareText,
  Search,
  Sparkles,
} from "lucide-react";
import {
  VEHICLE_CATALOG,
  getExtraIndexedModels,
  matchDocumentsForVehicle,
} from "../../config/vehicleCatalog";
import {
  extractApiError,
  listCentralDocuments,
  listChatSessions,
  listDocuments,
} from "../../services/api";
import ErrorBanner from "../common/ErrorBanner";
import MetricTile from "../common/MetricTile";
import GuidedMatcherCard from "./GuidedMatcherCard";
import VehicleSpotlightModal from "./VehicleSpotlightModal";

const SEGMENT_TABS = [
  { id: "ready", label: "Brochure Ready" },
  { id: "all", label: "All Lineup" },
  { id: "suv", label: "SUVs" },
  { id: "sedan", label: "Sedans" },
  { id: "hatchback", label: "Hatchbacks" },
];

export default function BentoDashboard({
  healthState,
  apiBaseUrl,
  user,
  onLaunchAssistant,
  mode = "dashboard",
}) {
  const navigate = useNavigate();

  const [stats, setStats] = useState({
    loading: true,
    error: "",
    centralCount: 0,
    privateTotal: 0,
    privateCompleted: 0,
    chatSessions: 0,
  });
  const [accessibleDocs, setAccessibleDocs] = useState([]);
  const [segmentFilter, setSegmentFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedVehicle, setSelectedVehicle] = useState(null);

  const loadWorkspaceStats = useCallback(async () => {
    setStats((prev) => ({ ...prev, loading: true, error: "" }));
    try {
      const [centralRes, privateRes, sessionRes] = await Promise.all([
        listCentralDocuments(),
        listDocuments(),
        listChatSessions(),
      ]);

      const centralItems = Array.isArray(centralRes?.items) ? centralRes.items : [];
      const privateItems = Array.isArray(privateRes?.items) ? privateRes.items : [];
      const completedPrivate = privateItems.filter((d) => d.status === "Completed");

      setAccessibleDocs([...centralItems, ...completedPrivate]);
      const availableCount = VEHICLE_CATALOG.filter(
        (v) => matchDocumentsForVehicle(v.key, [...centralItems, ...completedPrivate]).length > 0
      ).length;
      if (availableCount > 0) {
        setSegmentFilter((curr) => (curr === "all" ? "ready" : curr));
      }

      setStats({
        loading: false,
        error: "",
        centralCount: centralItems.length,
        privateTotal: privateItems.length,
        privateCompleted: completedPrivate.length,
        chatSessions: Number(sessionRes?.total ?? sessionRes?.items?.length ?? 0),
      });
    } catch (err) {
      setStats((prev) => ({
        ...prev,
        loading: false,
        error: extractApiError(err, "Backend telemetry unavailable. Start the API server to sync brochures."),
      }));
    }
  }, []);

  useEffect(() => {
    loadWorkspaceStats();
  }, [loadWorkspaceStats]);

  function launchAssistant({ vehicleModel = "", prompt = "" } = {}) {
    setSelectedVehicle(null);
    onLaunchAssistant({ vehicleModel, prompt });
  }

  const totalReady = stats.centralCount + stats.privateCompleted;

  const catalogEntries = VEHICLE_CATALOG.map((vehicle) => ({
    vehicle,
    matchingDocs: matchDocumentsForVehicle(vehicle.key, accessibleDocs),
  }));

  const filteredEntries = catalogEntries.filter(({ vehicle, matchingDocs }) => {
    if (segmentFilter === "ready" && matchingDocs.length === 0) return false;
    if (
      (segmentFilter === "suv" ||
        segmentFilter === "sedan" ||
        segmentFilter === "hatchback") &&
      vehicle.segment !== segmentFilter
    ) {
      return false;
    }

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      return (
        vehicle.name.toLowerCase().includes(q) ||
        vehicle.category.toLowerCase().includes(q) ||
        vehicle.description.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const extraIndexedModels = getExtraIndexedModels(accessibleDocs);

  const isShowroomOnly = mode === "showroom";

  return (
    <div className="space-y-6">
      {isShowroomOnly ? (
        <section className="flex flex-col justify-between gap-4 rounded-2xl border border-[#262B38] bg-[#181B23] p-5 text-white shadow-sm sm:flex-row sm:items-center sm:p-6">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#262B38] bg-[#0F1117] px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-[#60A5FA] uppercase">
              Digital Showroom
            </span>
            <h2 className="font-display text-xl font-bold text-white sm:text-2xl">
              Hyundai Model Lineup &amp; Brochure Coverage
            </h2>
            <p className="text-xs leading-relaxed text-[#9CA3AF] sm:text-sm">
              Inspect vehicle details, view matching Central or Private PDFs, or launch AI consultation directly for any model.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <button
              type="button"
              onClick={() => navigate("/vault")}
              className="inline-flex items-center gap-2 rounded-xl border border-[#343B4D] bg-[#0F1117] px-3.5 py-2 text-xs font-semibold text-white hover:border-[#2563EB]"
            >
              <BookOpen className="h-3.5 w-3.5 text-[#3B82F6]" />
              Brochure Vault
            </button>
            <button
              type="button"
              onClick={() => launchAssistant()}
              className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#FB923C]" />
              Ask AI Studio
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* 1. Top Telemetry Strip */}
          <section aria-label="Workspace telemetry" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricTile
          label="Central Official"
          value={stats.centralCount}
          sublabel="shared brochures"
          icon={Globe}
          accent="blue"
          loading={stats.loading}
        />
        <MetricTile
          label="My Private PDFs"
          value={stats.privateTotal}
          sublabel="isolated workspace"
          icon={Lock}
          accent="graphite"
          loading={stats.loading}
        />
        <MetricTile
          label="Indexed & Ready"
          value={totalReady}
          sublabel="active in RAG"
          icon={CheckCircle2}
          accent="emerald"
          loading={stats.loading}
        />
        <MetricTile
          label="AI Consultations"
          value={stats.chatSessions}
          sublabel="saved threads"
          icon={MessageSquareText}
          accent="orange"
          loading={stats.loading}
        />
      </section>

      {stats.error && (
        <ErrorBanner message={stats.error} onRetry={loadWorkspaceStats} />
      )}

      {/* 2. Asymmetric 12-Col Hero Bento */}
      <section className="grid gap-5 lg:grid-cols-12">
        <div className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[#262B38] bg-[#181B23] p-6 text-white shadow-sm sm:p-8 lg:col-span-7">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-20 -right-16 h-64 w-64 rounded-full bg-[#2563EB]/20 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 left-12 h-56 w-56 rounded-full bg-[#F97316]/12 blur-3xl"
          />

          <div className="relative space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#262B38] bg-[#0F1117] px-3 py-1 font-mono text-[11px] font-medium text-[#60A5FA]">
                SHOWROOM COCKPIT
              </span>
              {user?.full_name && (
                <span className="text-xs text-[#9CA3AF]">
                  Signed in as <strong className="text-white">{user.full_name}</strong>
                </span>
              )}
            </div>

            <h1 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl lg:text-4xl">
              Precision Brochure Intelligence for Every Hyundai.
            </h1>

            <p className="max-w-xl text-sm leading-relaxed text-[#9CA3AF]">
              Inspect model specifications, run side-by-side trim comparisons, and
              verify every answer against official Central or Private PDF pages.
            </p>
          </div>

          <div className="relative mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#262B38] pt-5">
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() =>
                  document
                    .getElementById("lineup-showcase")
                    ?.scrollIntoView({ behavior: "smooth" })
                }
                className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
              >
                Explore Lineup
                <ArrowRight className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => launchAssistant()}
                className="inline-flex items-center gap-2 rounded-xl border border-[#343B4D] bg-[#0F1117] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:border-[#F97316]/60 hover:text-[#FB923C]"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#F97316]" />
                Open AI Studio
              </button>
            </div>

            <span className="font-mono text-[11px] text-[#9CA3AF]">
              {healthState?.status === "ok"
                ? `API v${healthState?.data?.version || "1.0.0"} · ${apiBaseUrl}`
                : "API Offline"}
            </span>
          </div>
        </div>

        <div className="lg:col-span-5">
          <GuidedMatcherCard onLaunchMatcher={launchAssistant} />
        </div>
      </section>

      {/* 3. Quick Comparison & Action Strip */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <button
          type="button"
          onClick={() =>
            launchAssistant({
              prompt:
                "Compare Hyundai Alcazar and Creta across engine, transmission, safety, comfort, and technology.",
            })
          }
          className="flex items-center justify-between gap-3 rounded-2xl border border-[#E5E7EB] bg-white p-4 text-left shadow-2xs transition-all hover:border-[#2563EB]/60 hover:shadow-sm"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#2563EB]">
              <GitCompareArrows className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-[#111827]">Compare Two Models</p>
              <p className="text-xs text-[#6B7280]">Alcazar vs Creta spec table</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-[#9CA3AF]" />
        </button>

        <button
          type="button"
          onClick={() =>
            launchAssistant({
              vehicleModel: "Alcazar",
              prompt: "Compare the available Alcazar variants.",
            })
          }
          className="flex items-center justify-between gap-3 rounded-2xl border border-[#E5E7EB] bg-white p-4 text-left shadow-2xs transition-all hover:border-[#F97316]/60 hover:shadow-sm"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFF7ED] text-[#EA580C]">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-[#111827]">Compare Trim Variants</p>
              <p className="text-xs text-[#6B7280]">Explore trim equipment tiers</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-[#9CA3AF]" />
        </button>

        <button
          type="button"
          onClick={() => navigate("/vault")}
          className="flex items-center justify-between gap-3 rounded-2xl border border-[#E5E7EB] bg-white p-4 text-left shadow-2xs transition-all hover:border-[#181B23]/40 hover:shadow-sm sm:col-span-2 lg:col-span-1"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#181B23] text-white">
              <BookOpen className="h-5 w-5 text-[#3B82F6]" />
            </div>
            <div>
              <p className="text-sm font-bold text-[#111827]">Manage Brochure Vault</p>
              <p className="text-xs text-[#6B7280]">Browse Central or upload Private PDFs</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-[#9CA3AF]" />
        </button>
      </section>
        </>
      )}

      {/* 4. Horizontal Split Vehicle Lineup Showcase */}
      <section id="lineup-showcase" className="space-y-4 scroll-mt-24">
        <div className="flex flex-col justify-between gap-3 md:flex-row md:items-end">
          <div>
            <p className="font-mono text-[11px] font-semibold tracking-wider text-[#2563EB] uppercase">
              Hyundai Model Lineup
            </p>
            <h2 className="font-display text-xl font-bold text-[#111827]">
              Explore Vehicles &amp; Brochure Coverage
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#9CA3AF]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter models..."
                aria-label="Filter Hyundai models"
                className="w-44 rounded-xl border border-[#E5E7EB] bg-white py-1.5 pr-3 pl-8 text-xs text-[#111827] outline-none focus:border-[#2563EB]"
              />
            </div>

            <div
              className="inline-flex flex-wrap rounded-xl border border-[#E5E7EB] bg-white p-1"
              role="group"
              aria-label="Filter vehicles by segment"
            >
              {SEGMENT_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSegmentFilter(tab.id)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                    segmentFilter === tab.id
                      ? "bg-[#181B23] text-white"
                      : "text-[#6B7280] hover:text-[#111827]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {filteredEntries.map(({ vehicle, matchingDocs }) => {
            const hasBrochure = matchingDocs.length > 0;
            return (
              <article
                key={vehicle.key}
                className="group flex flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-2xs transition-all hover:border-[#2563EB]/50 hover:shadow-md sm:flex-row"
              >
                <div
                  onClick={() => setSelectedVehicle({ vehicle, matchingDocs })}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedVehicle({ vehicle, matchingDocs });
                    }
                  }}
                  aria-label={`Inspect ${vehicle.name}`}
                  className="relative aspect-[16/10] w-full shrink-0 cursor-pointer overflow-hidden bg-[#181B23] sm:aspect-auto sm:w-52"
                >
                  <img
                    src={vehicle.image}
                    alt={`${vehicle.name} studio vehicle preview`}
                    loading="lazy"
                    className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.04]"
                  />
                  <span className="absolute top-2.5 left-2.5 rounded-md bg-[#0F1117]/85 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
                    {vehicle.category}
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display text-base font-bold text-[#111827]">
                        {vehicle.name}
                      </h3>
                      {!stats.loading && (
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            hasBrochure
                              ? "bg-emerald-50 text-[#059669] ring-1 ring-[#10B981]/25"
                              : "bg-[#F3F4F6] text-[#6B7280] ring-1 ring-[#E5E7EB]"
                          }`}
                        >
                          {hasBrochure
                            ? `${matchingDocs.length} Brochure${matchingDocs.length > 1 ? "s" : ""}`
                            : "No Brochure"}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#6B7280]">
                      {vehicle.description}
                    </p>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedVehicle({ vehicle, matchingDocs })}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 text-xs font-semibold text-[#111827] hover:bg-[#F3F4F6]"
                    >
                      <Eye className="h-3.5 w-3.5 text-[#374151]" />
                      Inspect
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        launchAssistant({
                          vehicleModel: hasBrochure ? vehicle.key : "",
                          prompt: vehicle.explorePrompt,
                        })
                      }
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#181B23] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2563EB]"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-[#FB923C]" />
                      Ask AI
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {!stats.loading && extraIndexedModels.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5E7EB] bg-white px-5 py-3.5">
            <span className="text-xs font-semibold text-[#111827]">
              Additional indexed brochures in Vault:
            </span>
            <div className="flex flex-wrap gap-2">
              {extraIndexedModels.map((extra) => (
                <button
                  key={extra.key}
                  type="button"
                  onClick={() =>
                    launchAssistant({
                      vehicleModel: extra.key,
                      prompt: `Explain the important features of ${extra.name}.`,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#2563EB]/30 bg-[#EFF6FF] px-3 py-1 text-xs font-semibold text-[#1D4ED8] hover:bg-[#2563EB] hover:text-white"
                >
                  {extra.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {selectedVehicle && (
        <VehicleSpotlightModal
          vehicle={selectedVehicle.vehicle}
          matchingDocs={selectedVehicle.matchingDocs}
          onClose={() => setSelectedVehicle(null)}
          onAskAI={launchAssistant}
          onOpenVault={() => navigate("/vault")}
        />
      )}
    </div>
  );
}
