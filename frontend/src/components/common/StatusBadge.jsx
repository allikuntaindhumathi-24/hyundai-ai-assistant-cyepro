import { AlertCircle, CheckCircle2, Clock, Globe, Loader2, Lock } from "lucide-react";

const STATUS_STYLES = {
  Completed: "border-[#10B981]/30 bg-emerald-50 text-[#059669]",
  Processing: "border-[#2563EB]/30 bg-[#EFF6FF] text-[#2563EB]",
  Pending: "border-[#F59E0B]/30 bg-[#FFF7ED] text-[#C2410C]",
  Failed: "border-[#EF4444]/30 bg-red-50 text-[#DC2626]",
};

export function StatusBadge({ status }) {
  const tone = STATUS_STYLES[status] || "border-[#E5E7EB] bg-[#F3F4F6] text-[#6B7280]";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${tone}`}
    >
      {status === "Completed" ? (
        <CheckCircle2 className="h-3 w-3 shrink-0" />
      ) : status === "Processing" ? (
        <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
      ) : status === "Failed" ? (
        <AlertCircle className="h-3 w-3 shrink-0" />
      ) : (
        <Clock className="h-3 w-3 shrink-0" />
      )}
      {status}
    </span>
  );
}

export function SourceScopeBadge({ visibility }) {
  const isCentral = visibility === "global" || visibility === "Central";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold ${
        isCentral
          ? "bg-[#EFF6FF] text-[#1D4ED8] ring-1 ring-[#2563EB]/25"
          : "bg-[#181B23]/8 text-[#181B23] ring-1 ring-[#181B23]/15"
      }`}
    >
      {isCentral ? (
        <Globe className="h-3 w-3 text-[#2563EB]" />
      ) : (
        <Lock className="h-3 w-3 text-[#374151]" />
      )}
      {isCentral ? "Central" : "Private"}
    </span>
  );
}
