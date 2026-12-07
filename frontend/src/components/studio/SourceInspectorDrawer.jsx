import {
  BookOpen,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  PanelRightClose,
  X,
} from "lucide-react";
import { SourceScopeBadge } from "../common/StatusBadge";

export default function SourceInspectorDrawer({
  citation,
  documentMeta,
  downloading,
  onDownload,
  onOpenVault,
  onClose,
}) {
  const scopeType =
    citation?.source_type ||
    (citation?.visibility === "central" || documentMeta?.visibility === "global"
      ? "Central"
      : "Private");
  const excerptText = citation?.excerpt_preview || citation?.excerpt || "";

  const drawerBody = (
    <div className="flex h-full flex-col bg-white">
      <div className="flex items-center justify-between border-b border-[#E5E7EB] px-4 py-3.5">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-[#2563EB]" />
          <h3 className="font-display text-sm font-bold text-[#111827]">
            Source Inspector
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close source inspector"
          className="rounded-lg p-1 text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]"
        >
          <PanelRightClose className="hidden h-4 w-4 lg:block" />
          <X className="h-4 w-4 lg:hidden" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {!citation ? (
          <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-dashed border-[#D1D5DB] bg-[#F9FAFB] p-5 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#181B23] text-[#3B82F6]">
              <BookOpen className="h-5 w-5" />
            </div>
            <p className="mt-3 text-xs font-bold text-[#111827]">
              No Citation Selected
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-[#6B7280]">
              Click any source badge beneath an AI response to inspect its PDF
              filename, page number, and Central or Private provenance.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#262B38] bg-[#181B23] p-4 text-white">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded bg-[#2563EB] px-2 py-0.5 font-mono text-[10px] font-semibold text-white">
                  PAGE {citation.page_number}
                </span>
                <SourceScopeBadge visibility={scopeType} />
              </div>
              <p className="mt-2.5 break-words font-display text-sm font-bold text-white">
                {citation.filename}
              </p>
              {citation.vehicle_model && (
                <p className="mt-1 text-xs text-[#9CA3AF]">
                  Model:{" "}
                  <strong className="text-white">{citation.vehicle_model}</strong>
                </p>
              )}
            </div>

            <div className="space-y-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3.5 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-[#6B7280]">Source Type</span>
                <span className="font-semibold text-[#111827]">{scopeType}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#6B7280]">Cited Page</span>
                <span className="font-mono font-semibold text-[#2563EB]">
                  Page {citation.page_number}
                </span>
              </div>
              {citation.document_id && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#6B7280]">Document Ref</span>
                  <span className="font-mono text-[11px] text-[#374151]">
                    #{citation.document_id.slice(0, 8)}
                  </span>
                </div>
              )}
              {typeof citation.similarity === "number" && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#6B7280]">Match Score</span>
                  <span className="font-mono text-[#111827]">
                    {Math.round(citation.similarity * 100)}%
                  </span>
                </div>
              )}
              {documentMeta?.status && (
                <div className="flex justify-between gap-2">
                  <span className="text-[#6B7280]">Document Status</span>
                  <span className="font-semibold text-[#059669]">
                    {documentMeta.status}
                  </span>
                </div>
              )}
            </div>

            {excerptText && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold tracking-wider text-[#6B7280] uppercase">
                  Relevant Excerpt
                </p>
                <blockquote className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3 text-xs leading-relaxed text-[#374151]">
                  {excerptText}
                </blockquote>
              </div>
            )}

            <div className="flex flex-col gap-2 pt-1">
              {citation.document_id && (
                <button
                  type="button"
                  onClick={() =>
                    onDownload(citation.document_id, citation.filename)
                  }
                  disabled={downloading}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
                >
                  {downloading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  Download PDF
                </button>
              )}

              {onOpenVault && (
                <button
                  type="button"
                  onClick={onOpenVault}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-4 py-2 text-xs font-semibold text-[#111827] hover:bg-[#F3F4F6]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open Brochure Vault
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return drawerBody;
}
