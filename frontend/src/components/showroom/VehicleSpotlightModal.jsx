import { useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  MessageSquareText,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { downloadDocumentBlob, extractApiError } from "../../services/api";
import { formatBytes, formatDate, triggerBlobDownload } from "../../utils/formatters";
import { SourceScopeBadge } from "../common/StatusBadge";
import Vehicle3DViewer from "./Vehicle3DViewer";

export default function VehicleSpotlightModal({
  vehicle,
  matchingDocs = [],
  onClose,
  onAskAI,
  onOpenVault,
}) {
  const [downloadingId, setDownloadingId] = useState(null);
  const [downloadError, setDownloadError] = useState("");

  if (!vehicle) return null;

  const hasBrochure = matchingDocs.length > 0;

  async function handleDownload(doc) {
    setDownloadError("");
    setDownloadingId(doc.id);
    try {
      const blob = await downloadDocumentBlob(doc.id);
      triggerBlobDownload(blob, doc.original_filename);
    } catch (err) {
      setDownloadError(extractApiError(err, "Unable to download brochure PDF."));
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1117]/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vehicle-spotlight-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#262B38] bg-[#181B23] px-5 py-4 text-white sm:px-6">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-[#2563EB] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                {vehicle.category}
              </span>
              {hasBrochure ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-[#10B981]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#34D399] ring-1 ring-[#10B981]/30">
                  <CheckCircle2 className="h-3 w-3" />
                  Brochure Ready
                </span>
              ) : (
                <span className="rounded-md bg-[#262B38] px-2.5 py-0.5 text-[11px] font-medium text-[#9CA3AF]">
                  No Brochure Uploaded
                </span>
              )}
            </div>
            <h3
              id="vehicle-spotlight-title"
              className="mt-1.5 font-display text-lg font-bold text-white sm:text-xl"
            >
              {vehicle.name}
            </h3>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close vehicle details"
            className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-[#262B38] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
          <Vehicle3DViewer
            vehicleName={vehicle.name}
            modelPath={vehicle.modelPath}
            fallbackImage={vehicle.image}
            className="h-56 sm:h-72"
          />

          <p className="text-sm leading-relaxed text-[#374151]">
            {vehicle.description}
          </p>

          <div className="rounded-xl border border-[#E5E7EB] bg-[#F3F4F6] p-4">
            <div className="flex items-center justify-between gap-2">
              <h4 className="flex items-center gap-2 text-xs font-semibold tracking-wider text-[#111827] uppercase">
                <BookOpen className="h-3.5 w-3.5 text-[#2563EB]" />
                Indexed Brochures for {vehicle.name}
              </h4>
              <span className="font-mono text-xs font-semibold text-[#6B7280]">
                {matchingDocs.length} PDF{matchingDocs.length === 1 ? "" : "s"}
              </span>
            </div>

            {downloadError && (
              <p className="mt-2 text-xs font-medium text-[#EF4444]">
                {downloadError}
              </p>
            )}

            {hasBrochure ? (
              <div className="mt-3 space-y-2">
                {matchingDocs.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex flex-col justify-between gap-2.5 rounded-xl border border-[#E5E7EB] bg-white p-3 sm:flex-row sm:items-center"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <FileText className="h-4 w-4 shrink-0 text-[#2563EB]" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#111827]">
                          {doc.original_filename}
                        </p>
                        <p className="font-mono text-[11px] text-[#6B7280]">
                          {doc.vehicle_model} · {formatBytes(doc.file_size_bytes)} ·{" "}
                          {formatDate(doc.uploaded_at)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center">
                      <SourceScopeBadge visibility={doc.visibility} />
                      <button
                        type="button"
                        onClick={() => handleDownload(doc)}
                        disabled={downloadingId === doc.id}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#111827] hover:bg-[#F3F4F6] disabled:opacity-50"
                      >
                        {downloadingId === doc.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Download className="h-3 w-3" />
                        )}
                        PDF
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-3 flex flex-col items-start justify-between gap-3 rounded-xl border border-dashed border-[#D1D5DB] bg-white p-4 text-xs text-[#6B7280] sm:flex-row sm:items-center">
                <p>
                  No indexed PDF brochure for{" "}
                  <strong className="text-[#111827]">{vehicle.name}</strong> is
                  available yet.
                </p>
                {onOpenVault && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenVault();
                    }}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#181B23] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#262B38]"
                  >
                    <Upload className="h-3.5 w-3.5 text-[#FB923C]" />
                    Open Brochure Vault
                  </button>
                )}
              </div>
            )}
          </div>

          {hasBrochure && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#111827]">
                Quick Brochure Prompts
              </p>
              <div className="flex flex-wrap gap-2">
                {[
                  {
                    label: "Key Features",
                    prompt: `Explain the important features of ${vehicle.name}.`,
                  },
                  {
                    label: "Engine & Gearbox",
                    prompt: `What are the engine specifications and transmission options of ${vehicle.name}?`,
                  },
                  {
                    label: "Safety & ADAS",
                    prompt: `Explain the safety and ADAS features of ${vehicle.name}.`,
                  },
                  {
                    label: "Compare Variants",
                    prompt: `Compare the available ${vehicle.key} variants.`,
                  },
                ].map((topic) => (
                  <button
                    key={topic.label}
                    type="button"
                    onClick={() =>
                      onAskAI({
                        vehicleModel: vehicle.key,
                        prompt: topic.prompt,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#111827] transition-colors hover:border-[#2563EB] hover:bg-[#EFF6FF]"
                  >
                    <Sparkles className="h-3 w-3 text-[#F97316]" />
                    {topic.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#E5E7EB] bg-[#F9FAFB] px-5 py-3.5 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#E5E7EB] bg-white px-4 py-2 text-xs font-semibold text-[#374151] hover:bg-[#F3F4F6]"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() =>
              onAskAI({
                vehicleModel: hasBrochure ? vehicle.key : "",
                prompt: vehicle.explorePrompt,
              })
            }
            className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
          >
            <MessageSquareText className="h-3.5 w-3.5" />
            Consult AI about {vehicle.name}
          </button>
        </div>
      </div>
    </div>
  );
}
