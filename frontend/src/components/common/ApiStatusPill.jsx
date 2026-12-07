import { Activity, RefreshCw } from "lucide-react";

export default function ApiStatusPill({
  healthState,
  onRetry,
  surface = "dark",
  showRetryButton = true,
}) {
  const { status, loading } = healthState || {};
  const isOk = status === "ok";

  const darkTone = isOk
    ? "border-[#10B981]/30 bg-[#10B981]/10 text-[#34D399]"
    : loading
      ? "border-[#F59E0B]/30 bg-[#F59E0B]/10 text-[#FBBF24]"
      : "border-[#EF4444]/30 bg-[#EF4444]/10 text-[#F87171]";

  const lightTone = isOk
    ? "border-[#10B981]/30 bg-emerald-50 text-[#059669]"
    : loading
      ? "border-[#F59E0B]/30 bg-amber-50 text-[#D97706]"
      : "border-[#EF4444]/30 bg-red-50 text-[#DC2626]";

  const dotClass = isOk
    ? "bg-[#10B981]"
    : loading
      ? "bg-[#F59E0B] animate-pulse"
      : "bg-[#EF4444]";

  const label = isOk
    ? "API Connected"
    : loading
      ? "Checking API..."
      : "API Offline";

  return (
    <div className="inline-flex shrink-0 items-center gap-1.5">
      <span
        className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 font-mono text-[11px] font-medium ${
          surface === "dark" ? darkTone : lightTone
        }`}
      >
        <span className={`h-2 w-2 rounded-full ${dotClass}`} />
        <Activity className="hidden h-3 w-3 sm:inline" />
        <span>{label}</span>
      </span>

      {showRetryButton && onRetry && (
        <button
          type="button"
          onClick={onRetry}
          disabled={loading}
          title="Re-check backend /health"
          aria-label="Re-check backend health"
          className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border transition-colors disabled:opacity-50 ${
            surface === "dark"
              ? "border-[#262B38] bg-[#181B23] text-[#D1D5DB] hover:border-[#3B82F6]/50 hover:text-white"
              : "border-[#E5E7EB] bg-white text-[#374151] hover:bg-[#F3F4F6]"
          }`}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
        </button>
      )}
    </div>
  );
}
