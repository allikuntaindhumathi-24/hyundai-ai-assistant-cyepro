import { Loader2 } from "lucide-react";

const ACCENT_MAP = {
  blue: {
    light: "bg-[#EFF6FF] text-[#2563EB]",
    dark: "bg-[#2563EB]/15 text-[#60A5FA]",
  },
  orange: {
    light: "bg-[#FFF7ED] text-[#EA580C]",
    dark: "bg-[#F97316]/15 text-[#FB923C]",
  },
  emerald: {
    light: "bg-emerald-50 text-[#059669]",
    dark: "bg-[#10B981]/15 text-[#34D399]",
  },
  graphite: {
    light: "bg-[#F3F4F6] text-[#181B23]",
    dark: "bg-white/10 text-[#E5E7EB]",
  },
};

export default function MetricTile({
  label,
  value,
  sublabel,
  icon: Icon,
  accent = "blue",
  surface = "light",
  loading = false,
}) {
  const isDark = surface === "dark";
  const iconTone = ACCENT_MAP[accent]?.[surface] || ACCENT_MAP.blue[surface];

  return (
    <div
      className={`rounded-2xl border p-4 transition-colors ${
        isDark
          ? "border-[#262B38] bg-[#181B23] text-white"
          : "border-[#E5E7EB] bg-white text-[#111827] shadow-2xs"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <p
          className={`text-[11px] font-semibold tracking-wider uppercase ${
            isDark ? "text-[#9CA3AF]" : "text-[#6B7280]"
          }`}
        >
          {label}
        </p>
        {Icon && (
          <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${iconTone}`}>
            <Icon className="h-4 w-4" />
          </div>
        )}
      </div>

      <div className="mt-2.5 flex items-baseline gap-2">
        {loading ? (
          <Loader2 className="h-5 w-5 animate-spin text-[#2563EB]" />
        ) : (
          <p className="font-display text-2xl font-bold tracking-tight">{value}</p>
        )}
        {sublabel && (
          <span className={`truncate text-xs ${isDark ? "text-[#9CA3AF]" : "text-[#6B7280]"}`}>
            {sublabel}
          </span>
        )}
      </div>
    </div>
  );
}
