import { Gauge } from "lucide-react";

export default function BrandMark({
  subtitle = "Automotive AI Copilot",
  compact = false,
  iconOnly = false,
}) {
  return (
    <div className={`flex items-center ${iconOnly ? "justify-center" : "gap-3"}`}>
      <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#181B23] ring-1 ring-[#343B4D]">
        <Gauge className="h-5 w-5 text-[#3B82F6]" />
        <span
          aria-hidden="true"
          className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full bg-[#F97316] ring-2 ring-[#0F1117]"
        />
      </div>
      {!iconOnly && (
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="font-display text-sm font-bold tracking-wide text-white uppercase">
              Hyundai
            </span>
            <span className="rounded bg-[#2563EB]/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#60A5FA] ring-1 ring-[#2563EB]/30">
              COPILOT
            </span>
          </div>
          {!compact && (
            <p className="truncate text-[11px] text-[#9CA3AF]">{subtitle}</p>
          )}
        </div>
      )}
    </div>
  );
}
