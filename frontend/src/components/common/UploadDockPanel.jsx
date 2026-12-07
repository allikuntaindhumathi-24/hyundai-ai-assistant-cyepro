import { useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  FileUp,
  Info,
  Loader2,
  X,
} from "lucide-react";
import { extractApiError } from "../../services/api";
import { formatBytes } from "../../utils/formatters";

export const HYUNDAI_MODELS = [
  "Alcazar",
  "Creta",
  "i20",
  "Aura",
  "Verna",
  "Exter",
  "Venue",
  "Tucson",
  "Santa Fe",
  "Kona",
  "IONIQ 5",
  "IONIQ 6",
  "Palisade",
  "Other (Custom)",
];

export const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024;

export default function UploadDockPanel({
  title,
  description,
  submitLabel,
  scopeLabel = "Private",
  onUpload,
  onUploaded,
}) {
  const fileInputRef = useRef(null);

  const [selectedFile, setSelectedFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [selectedModelOption, setSelectedModelOption] = useState(HYUNDAI_MODELS[0]);
  const [customModel, setCustomModel] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState("");
  const [uploadSuccess, setUploadSuccess] = useState("");

  function validateSelectedFile(file) {
    if (!file) return "Please select a PDF file.";
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      return "Only .pdf files are allowed.";
    }
    if (file.type && file.type !== "application/pdf") {
      return "Invalid MIME type. Expected application/pdf.";
    }
    if (file.size <= 0) {
      return "Selected PDF file is empty.";
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      return "PDF exceeds the maximum allowed size of 20 MB.";
    }
    return "";
  }

  function handleFileChosen(file) {
    setUploadError("");
    setUploadSuccess("");
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const validationMsg = validateSelectedFile(file);
    if (validationMsg) {
      setSelectedFile(null);
      setUploadError(validationMsg);
      return;
    }
    setSelectedFile(file);
  }

  function handleClearSelectedFile(event) {
    event?.stopPropagation();
    setSelectedFile(null);
    setUploadError("");
    setUploadSuccess("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function handleDrop(event) {
    event.preventDefault();
    setIsDragging(false);
    const droppedFile = event.dataTransfer?.files?.[0];
    handleFileChosen(droppedFile);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setUploadError("");
    setUploadSuccess("");

    const fileError = validateSelectedFile(selectedFile);
    if (fileError) {
      setUploadError(fileError);
      return;
    }

    const resolvedModel =
      selectedModelOption === "Other (Custom)"
        ? customModel.trim()
        : selectedModelOption;

    if (resolvedModel.length < 2) {
      setUploadError("Please select or enter a valid Hyundai vehicle model.");
      return;
    }

    if (!onUpload) {
      setUploadError("Upload endpoint is not connected yet.");
      return;
    }

    setUploading(true);
    setUploadProgress(0);
    try {
      const created = await onUpload(
        selectedFile,
        resolvedModel,
        (progressEvent) => {
          if (progressEvent.total) {
            setUploadProgress(
              Math.round((progressEvent.loaded * 100) / progressEvent.total)
            );
          }
        }
      );

      onUploaded?.(created);
      setSelectedFile(null);
      setCustomModel("");
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      if (created?.status === "Failed") {
        setUploadError(
          created.error_message ||
            `Uploaded "${created.original_filename}", but extraction failed.`
        );
      } else if (created?.status === "Pending" || created?.status === "Processing") {
        setUploadSuccess(
          `Uploaded "${created.original_filename}" for ${created.vehicle_model} — queued for PDF text extraction.`
        );
      } else if (created) {
        setUploadSuccess(
          `Uploaded "${created.original_filename}" for ${created.vehicle_model} (${created.status}).`
        );
      }
    } catch (err) {
      setUploadError(extractApiError(err, "PDF upload failed. Ensure the backend API is running."));
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  }

  const pipelineSteps = ["Validate", "Extract", "Embed", "Index"];

  return (
    <section className="rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-2xs">
      <div className="flex items-start justify-between gap-2">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-md bg-[#181B23] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#60A5FA] uppercase">
            {scopeLabel} Upload
          </span>
          <h3 className="mt-2 font-display text-base font-bold text-[#111827]">
            {title}
          </h3>
          <p className="mt-0.5 text-xs leading-relaxed text-[#6B7280]">
            {description}
          </p>
        </div>
      </div>

      {/* 4-stage pipeline indicator */}
      <div className="mt-4 grid grid-cols-4 gap-1.5 rounded-xl bg-[#F3F4F6] p-2">
        {pipelineSteps.map((step, idx) => (
          <div
            key={step}
            className={`rounded-lg px-2 py-1 text-center font-mono text-[10px] font-semibold ${
              uploading && uploadProgress >= (idx + 1) * 25
                ? "bg-[#2563EB] text-white"
                : "bg-white text-[#6B7280]"
            }`}
          >
            {idx + 1}. {step}
          </div>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-7 text-center transition-colors ${
            isDragging
              ? "border-[#2563EB] bg-[#EFF6FF]"
              : selectedFile
                ? "border-[#2563EB]/60 bg-[#F9FAFB]"
                : "border-[#D1D5DB] bg-[#F9FAFB] hover:border-[#2563EB] hover:bg-[#EFF6FF]/40"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={(e) => handleFileChosen(e.target.files?.[0] || null)}
          />

          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#181B23] text-[#3B82F6]">
            <FileUp className="h-5 w-5" />
          </div>

          {selectedFile ? (
            <div className="mt-3 flex max-w-full flex-col items-center gap-1.5">
              <div className="inline-flex max-w-full items-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 shadow-2xs">
                <FileText className="h-4 w-4 shrink-0 text-[#2563EB]" />
                <div className="min-w-0 text-left">
                  <p className="max-w-44 truncate text-xs font-semibold text-[#111827]">
                    {selectedFile.name}
                  </p>
                  <p className="font-mono text-[10px] text-[#6B7280]">
                    {formatBytes(selectedFile.size)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleClearSelectedFile}
                  aria-label="Remove selected PDF"
                  className="rounded-md p-1 text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#EF4444]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="text-[11px] text-[#6B7280]">Click or drop to replace</p>
            </div>
          ) : (
            <div className="mt-3 space-y-1">
              <p className="text-xs font-semibold text-[#111827]">
                Drop PDF brochure here or{" "}
                <span className="text-[#2563EB] underline underline-offset-2">
                  browse
                </span>
              </p>
              <p className="font-mono text-[10px] text-[#6B7280]">
                .PDF ONLY · MAX 20 MB
              </p>
            </div>
          )}
        </div>

        <div className="space-y-3">
          <div>
            <label
              htmlFor={`upload-model-${submitLabel}`}
              className="block text-xs font-semibold text-[#374151]"
            >
              Hyundai Vehicle Model
            </label>
            <select
              id={`upload-model-${submitLabel}`}
              value={selectedModelOption}
              onChange={(e) => setSelectedModelOption(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#D1D5DB] bg-white px-3 py-2 text-xs font-medium text-[#111827] outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
            >
              {HYUNDAI_MODELS.map((model) => (
                <option key={model} value={model}>
                  {model}
                </option>
              ))}
            </select>
          </div>

          {selectedModelOption === "Other (Custom)" ? (
            <div>
              <label
                htmlFor={`custom-model-${submitLabel}`}
                className="block text-xs font-semibold text-[#374151]"
              >
                Custom Model Name
              </label>
              <input
                id={`custom-model-${submitLabel}`}
                type="text"
                value={customModel}
                onChange={(e) => setCustomModel(e.target.value)}
                placeholder="e.g. Creta Electric"
                maxLength={120}
                className="mt-1.5 w-full rounded-xl border border-[#D1D5DB] bg-white px-3 py-2 text-xs text-[#111827] outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
              />
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 text-[11px] text-[#6B7280]">
              <Info className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" />
              <span>Choose &ldquo;Other (Custom)&rdquo; for EV or N Line trims.</span>
            </div>
          )}
        </div>

        {uploading && (
          <div className="space-y-1.5 rounded-xl border border-[#2563EB]/25 bg-[#EFF6FF] p-3">
            <div className="flex justify-between text-[11px] font-semibold text-[#1D4ED8]">
              <span className="flex items-center gap-1.5">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {uploadProgress < 100
                  ? "Uploading PDF..."
                  : "Extracting & indexing chunks..."}
              </span>
              <span className="font-mono">{uploadProgress}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-blue-100">
              <div
                className="h-full bg-[#2563EB] transition-all duration-150"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}

        {uploadError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-[#EF4444]/30 bg-red-50 p-3 text-xs text-[#DC2626]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{uploadError}</span>
          </div>
        )}

        {uploadSuccess && (
          <div className="flex items-start gap-2 rounded-xl border border-[#10B981]/30 bg-emerald-50 p-3 text-xs text-[#059669]">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{uploadSuccess}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={uploading || !selectedFile}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {uploading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <FileUp className="h-4 w-4" />
          )}
          {uploading ? "Processing Brochure..." : submitLabel}
        </button>
      </form>
    </section>
  );
}
