import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Download,
  Eye,
  FileText,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  deleteDocument,
  downloadDocumentBlob,
  extractApiError,
  getDocumentStatus,
  listCentralDocuments,
  listDocuments,
  retryDocumentIngestion,
  uploadDocument,
} from "../../services/api";
import { formatBytes, formatDate, triggerBlobDownload } from "../../utils/formatters";
import ConfirmModal from "../common/ConfirmModal";
import EmptyState from "../common/EmptyState";
import ErrorBanner from "../common/ErrorBanner";
import { SourceScopeBadge, StatusBadge } from "../common/StatusBadge";
import UploadDockPanel from "../common/UploadDockPanel";

const SCOPE_TABS = [
  { id: "all", label: "All Accessible" },
  { id: "global", label: "Central Official" },
  { id: "private", label: "My Private Uploads" },
];

const STATUS_OPTIONS = ["All", "Completed", "Processing", "Pending", "Failed"];

export default function BrochureVaultPage({ onAskAboutVehicle }) {
  const [centralDocs, setCentralDocs] = useState([]);
  const [privateDocs, setPrivateDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [activeActionId, setActiveActionId] = useState(null);

  const [scopeTab, setScopeTab] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [modelFilter, setModelFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [selectedDoc, setSelectedDoc] = useState(null);
  const [confirmDeleteDoc, setConfirmDeleteDoc] = useState(null);

  const loadVault = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const [centralRes, privateRes] = await Promise.all([
        listCentralDocuments(),
        listDocuments(),
      ]);
      const centralItems = Array.isArray(centralRes?.items) ? centralRes.items : [];
      const privateItems = Array.isArray(privateRes?.items) ? privateRes.items : [];
      setCentralDocs(centralItems);
      setPrivateDocs(privateItems);

      setSelectedDoc((prev) => {
        const combined = [...centralItems, ...privateItems];
        if (prev) {
          return combined.find((item) => item.id === prev.id) || combined[0] || null;
        }
        return combined[0] || null;
      });
    } catch (err) {
      setLoadError(
        extractApiError(err, "Unable to load Brochure Vault. Connect the backend API to sync PDFs.")
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadVault();
  }, [loadVault]);

  // Poll background extraction status for any Pending / Processing private uploads
  useEffect(() => {
    const activeIds = privateDocs
      .filter((d) => d.status === "Pending" || d.status === "Processing")
      .map((d) => d.id);

    if (activeIds.length === 0) return undefined;

    let cancelled = false;
    const timer = window.setInterval(async () => {
      try {
        const refreshed = await Promise.all(
          activeIds.map((id) => getDocumentStatus(id).catch(() => null))
        );
        if (cancelled) return;

        const updatesById = new Map(
          refreshed.filter(Boolean).map((doc) => [doc.id, doc])
        );
        if (updatesById.size === 0) return;

        setPrivateDocs((prev) =>
          prev.map((item) => updatesById.get(item.id) || item)
        );
        setSelectedDoc((prev) =>
          prev && updatesById.has(prev.id) ? updatesById.get(prev.id) : prev
        );
      } catch {
        // Ignore transient polling failures
      }
    }, 1200);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [privateDocs]);

  const allDocs = useMemo(() => [...centralDocs, ...privateDocs], [centralDocs, privateDocs]);

  const availableModels = useMemo(() => {
    const unique = new Set(
      allDocs.map((d) => d.vehicle_model?.trim()).filter(Boolean)
    );
    return ["All", ...Array.from(unique).sort()];
  }, [allDocs]);

  const filteredDocs = useMemo(() => {
    return allDocs.filter((doc) => {
      if (scopeTab !== "all" && doc.visibility !== scopeTab) return false;
      if (modelFilter !== "All" && doc.vehicle_model !== modelFilter) return false;
      if (statusFilter !== "All" && doc.status !== statusFilter) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          doc.original_filename?.toLowerCase().includes(q) ||
          doc.vehicle_model?.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [allDocs, scopeTab, modelFilter, statusFilter, searchQuery]);

  function handleUploaded(createdDoc) {
    if (!createdDoc) return;
    setPrivateDocs((prev) => [createdDoc, ...prev]);
    setSelectedDoc(createdDoc);
  }

  async function handleDownload(doc) {
    setActionError("");
    setActiveActionId(doc.id);
    try {
      const blob = await downloadDocumentBlob(doc.id);
      triggerBlobDownload(blob, doc.original_filename);
    } catch (err) {
      setActionError(extractApiError(err, "Failed to download PDF brochure."));
    } finally {
      setActiveActionId(null);
    }
  }

  async function handleRetry(doc) {
    if (doc.visibility !== "private") return;
    setActionError("");
    setActiveActionId(doc.id);
    try {
      const updated = await retryDocumentIngestion(doc.id);
      setPrivateDocs((prev) => prev.map((d) => (d.id === doc.id ? updated : d)));
      setSelectedDoc(updated);
      if (updated.status === "Failed" && updated.error_message) {
        setActionError(updated.error_message);
      }
    } catch (err) {
      setActionError(extractApiError(err, "Failed to retry ingestion."));
    } finally {
      setActiveActionId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDeleteDoc || confirmDeleteDoc.visibility !== "private") return;
    const target = confirmDeleteDoc;
    setActionError("");
    setActiveActionId(target.id);
    try {
      await deleteDocument(target.id);
      setPrivateDocs((prev) => prev.filter((d) => d.id !== target.id));
      if (selectedDoc?.id === target.id) {
        setSelectedDoc(null);
      }
      setConfirmDeleteDoc(null);
    } catch (err) {
      setActionError(extractApiError(err, "Failed to delete brochure."));
    } finally {
      setActiveActionId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <span className="rounded-md bg-[#181B23] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#60A5FA] uppercase">
            Personal Knowledge Repository
          </span>
          <h1 className="mt-1.5 font-display text-2xl font-bold text-[#111827]">
            Brochure Vault
          </h1>
          <p className="text-sm text-[#6B7280]">
            Browse read-only Central Hyundai brochures and manage your own private PDF uploads.
          </p>
        </div>

        <button
          type="button"
          onClick={loadVault}
          disabled={loading}
          className="inline-flex items-center gap-2 self-start rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2 text-xs font-semibold text-[#111827] shadow-2xs hover:bg-[#F9FAFB] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh Vault
        </button>
      </div>

      {loadError && <ErrorBanner message={loadError} onRetry={loadVault} />}
      {actionError && (
        <ErrorBanner message={actionError} onDismiss={() => setActionError("")} />
      )}

      {/* 8 / 4 Split Workspace */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left 8 Cols: Search, Filters & Document Cards */}
        <div className="space-y-4 lg:col-span-8">
          {/* Scope Tabs & Filter Toolbar */}
          <div className="space-y-3 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex flex-wrap rounded-xl bg-[#F3F4F6] p-1" role="tablist">
                {SCOPE_TABS.map((tab) => {
                  const count =
                    tab.id === "all"
                      ? allDocs.length
                      : tab.id === "global"
                        ? centralDocs.length
                        : privateDocs.length;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={scopeTab === tab.id}
                      onClick={() => setScopeTab(tab.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                        scopeTab === tab.id
                          ? "bg-[#181B23] text-white"
                          : "text-[#6B7280] hover:text-[#111827]"
                      }`}
                    >
                      {tab.label}{" "}
                      <span className="ml-1 font-mono text-[10px] opacity-80">
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <span className="font-mono text-[11px] text-[#6B7280]">
                {filteredDocs.length} shown
              </span>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-3">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#9CA3AF]" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search filename or model..."
                  aria-label="Search brochures"
                  className="w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] py-2 pr-3 pl-8 text-xs text-[#111827] outline-none focus:border-[#2563EB] focus:bg-white"
                />
              </div>

              <select
                value={modelFilter}
                onChange={(e) => setModelFilter(e.target.value)}
                aria-label="Filter by vehicle model"
                className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 text-xs font-medium text-[#111827] outline-none focus:border-[#2563EB] focus:bg-white"
              >
                {availableModels.map((model) => (
                  <option key={model} value={model}>
                    {model === "All" ? "All Vehicle Models" : model}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by processing status"
                className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 text-xs font-medium text-[#111827] outline-none focus:border-[#2563EB] focus:bg-white"
              >
                {STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st === "All" ? "All Statuses" : st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Document Cards List */}
          {loading ? (
            <div className="flex items-center justify-center gap-2.5 rounded-2xl border border-[#E5E7EB] bg-white py-14 text-sm text-[#6B7280]">
              <Loader2 className="h-5 w-5 animate-spin text-[#2563EB]" />
              <span>Loading Brochure Vault...</span>
            </div>
          ) : filteredDocs.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title={
                allDocs.length === 0
                  ? "No brochures in your vault yet"
                  : "No matching brochures"
              }
              description={
                allDocs.length === 0
                  ? "Upload a personal Hyundai PDF brochure using the Upload Dock on the right to start querying specifications."
                  : "Adjust your search text, vehicle model filter, or processing status filter."
              }
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {filteredDocs.map((doc) => {
                const isSelected = selectedDoc?.id === doc.id;
                const busy = activeActionId === doc.id;
                const isPrivate = doc.visibility === "private";

                return (
                  <article
                    key={doc.id}
                    onClick={() => setSelectedDoc(doc)}
                    className={`flex cursor-pointer flex-col justify-between rounded-2xl border bg-white p-4 transition-all ${
                      isSelected
                        ? "border-[#2563EB] ring-2 ring-[#2563EB]/15 shadow-sm"
                        : "border-[#E5E7EB] shadow-2xs hover:border-[#2563EB]/40"
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                              !isPrivate
                                ? "bg-[#EFF6FF] text-[#2563EB]"
                                : "bg-[#181B23] text-white"
                            }`}
                          >
                            <FileText className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-[#111827]">
                              {doc.original_filename}
                            </p>
                            <p className="text-[11px] font-medium text-[#6B7280]">
                              {doc.vehicle_model}
                            </p>
                          </div>
                        </div>

                        <SourceScopeBadge visibility={doc.visibility} />
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <StatusBadge status={doc.status} />
                        <span className="font-mono text-[10px] text-[#6B7280]">
                          {formatBytes(doc.file_size_bytes)} · {formatDate(doc.uploaded_at)}
                        </span>
                      </div>

                      {doc.error_message && (
                        <p className="mt-2 line-clamp-2 text-[11px] text-[#DC2626]">
                          {doc.error_message}
                        </p>
                      )}
                    </div>

                    <div
                      className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#F3F4F6] pt-3"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedDoc(doc)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#F3F4F6] px-2.5 py-1.5 text-[11px] font-semibold text-[#111827] hover:bg-[#E5E7EB]"
                      >
                        <Eye className="h-3 w-3" />
                        Preview
                      </button>

                      <div className="flex items-center gap-1.5">
                        {isPrivate &&
                          (doc.status === "Failed" || doc.status === "Pending") && (
                            <button
                              type="button"
                              onClick={() => handleRetry(doc)}
                              disabled={busy}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#F59E0B]/30 bg-[#FFF7ED] px-2.5 py-1.5 text-[11px] font-semibold text-[#C2410C] hover:bg-orange-100 disabled:opacity-50"
                            >
                              <RefreshCw
                                className={`h-3 w-3 ${busy ? "animate-spin" : ""}`}
                              />
                              Retry
                            </button>
                          )}

                        <button
                          type="button"
                          onClick={() => handleDownload(doc)}
                          disabled={busy}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#111827] hover:bg-[#F3F4F6] disabled:opacity-50"
                        >
                          {busy ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Download className="h-3 w-3" />
                          )}
                          PDF
                        </button>

                        {isPrivate && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteDoc(doc)}
                            disabled={busy}
                            aria-label={`Delete ${doc.original_filename}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#EF4444]/25 bg-red-50 px-2 py-1.5 text-[11px] font-semibold text-[#DC2626] hover:bg-red-100 disabled:opacity-50"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Right 4 Cols: Sticky Document Preview + Private Upload Dock */}
        <aside className="space-y-5 lg:col-span-4">
          {/* Document Preview Area */}
          <section className="rounded-2xl border border-[#262B38] bg-[#181B23] p-5 text-white shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-semibold tracking-wider text-[#60A5FA] uppercase">
                Document Preview
              </span>
              {selectedDoc && <SourceScopeBadge visibility={selectedDoc.visibility} />}
            </div>

            {selectedDoc ? (
              <div className="mt-3 space-y-4">
                <div>
                  <h3 className="break-words font-display text-base font-bold text-white">
                    {selectedDoc.original_filename}
                  </h3>
                  <p className="mt-0.5 text-xs text-[#9CA3AF]">
                    Model: <strong className="text-white">{selectedDoc.vehicle_model}</strong>
                  </p>
                </div>

                <div className="space-y-2 rounded-xl border border-[#262B38] bg-[#0F1117] p-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#9CA3AF]">Status</span>
                    <StatusBadge status={selectedDoc.status} />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#9CA3AF]">Access Scope</span>
                    <span className="font-semibold text-white">
                      {selectedDoc.visibility === "global"
                        ? "Central (Read-only)"
                        : "Private (Your Account)"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#9CA3AF]">File Size</span>
                    <span className="font-mono text-[#E5E7EB]">
                      {formatBytes(selectedDoc.file_size_bytes)}
                    </span>
                  </div>
                  {typeof selectedDoc.page_count === "number" && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#9CA3AF]">Pages</span>
                      <span className="font-mono text-[#E5E7EB]">
                        {selectedDoc.page_count}
                      </span>
                    </div>
                  )}
                  {selectedDoc.pdf_metadata?.title && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#9CA3AF]">PDF Title</span>
                      <span className="max-w-44 truncate text-right text-[#E5E7EB]">
                        {selectedDoc.pdf_metadata.title}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#9CA3AF]">Uploaded</span>
                    <span className="font-mono text-[11px] text-[#E5E7EB]">
                      {formatDate(selectedDoc.uploaded_at)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => handleDownload(selectedDoc)}
                    disabled={activeActionId === selectedDoc.id}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download PDF Brochure
                  </button>

                  {selectedDoc.status === "Completed" && onAskAboutVehicle && (
                    <button
                      type="button"
                      onClick={() =>
                        onAskAboutVehicle({
                          vehicleModel: selectedDoc.vehicle_model,
                          prompt: `Summarize the key specifications and highlights from ${selectedDoc.vehicle_model} brochure.`,
                        })
                      }
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#343B4D] bg-[#0F1117] px-4 py-2 text-xs font-semibold text-[#FB923C] hover:border-[#F97316]"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Query in AI Studio
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-dashed border-[#343B4D] bg-[#0F1117]/60 p-5 text-center text-xs text-[#9CA3AF]">
                Select any brochure card to inspect metadata, indexing status, and
                download or query actions.
              </div>
            )}
          </section>

          <UploadDockPanel
            title="Upload Private Brochure"
            description="Upload personal Hyundai PDF brochures (up to 20 MB) accessible strictly to your own account."
            submitLabel="Upload Private PDF"
            scopeLabel="Private"
            onUpload={uploadDocument}
            onUploaded={handleUploaded}
          />
        </aside>
      </div>

      <ConfirmModal
        open={Boolean(confirmDeleteDoc)}
        title="Delete Private Brochure?"
        description={
          confirmDeleteDoc
            ? `Permanently delete "${confirmDeleteDoc.original_filename}" (${confirmDeleteDoc.vehicle_model}) and its indexed vectors?`
            : ""
        }
        confirmLabel="Delete Permanently"
        busy={activeActionId === confirmDeleteDoc?.id}
        onCancel={() => setConfirmDeleteDoc(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
