import Link from "next/link";
import type { Icon } from "@/components/ui";
import { cx } from "@/components/ui";

/**
 * One stat tile, shared by the dashboard and list pages. A soft pastel tint, a
 * gentle coloured icon badge and dark text — same as the original admin.
 */
const TONES = {
  teal: {
    tile: "from-primary-50 to-white border-primary-100",
    badge: "bg-primary-100 text-primary-700",
    accent: "text-primary-700",
    bar: "bg-primary-500",
    track: "bg-primary-100",
  },
  sky: { tile: "from-sky-50 to-white border-sky-100", badge: "bg-sky-100 text-sky-700", accent: "text-sky-700", bar: "bg-sky-500", track: "bg-sky-100" },
  indigo: { tile: "from-indigo-50 to-white border-indigo-100", badge: "bg-indigo-100 text-indigo-700", accent: "text-indigo-700", bar: "bg-indigo-500", track: "bg-indigo-100" },
  amber: { tile: "from-amber-50 to-white border-amber-100", badge: "bg-amber-100 text-amber-700", accent: "text-amber-700", bar: "bg-amber-500", track: "bg-amber-100" },
  violet: { tile: "from-violet-50 to-white border-violet-100", badge: "bg-violet-100 text-violet-700", accent: "text-violet-700", bar: "bg-violet-500", track: "bg-violet-100" },
  emerald: { tile: "from-emerald-50 to-white border-emerald-100", badge: "bg-emerald-100 text-emerald-700", accent: "text-emerald-700", bar: "bg-emerald-500", track: "bg-emerald-100" },
  rose: { tile: "from-rose-50 to-white border-rose-100", badge: "bg-rose-100 text-rose-700", accent: "text-rose-700", bar: "bg-rose-500", track: "bg-rose-100" },
};

export type StatTileProps = {
  label: string;
  value: string | number;
  icon: Icon;
  color?: keyof typeof TONES;
  sub?: string;
  url?: string;
  progress?: number;
  pulse?: boolean;
  size?: "sm" | "md";
};

export function StatTile({ label, value, icon: IconCmp, color = "teal", sub, url, progress, pulse, size = "md" }: StatTileProps) {
  const tone = TONES[color];
  const small = size === "sm";
  const className = cx(
    "group relative block overflow-hidden rounded-2xl border bg-gradient-to-br shadow-[0_1px_2px_rgba(23,33,31,0.04)] transition",
    tone.tile,
    small ? "p-4" : "p-5",
    url && "hover:-translate-y-0.5 hover:shadow-md",
  );
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <p className={cx(small ? "text-[11px] font-semibold uppercase tracking-wide" : "text-sm font-medium", "text-gray-600")}>{label}</p>
        <span className={cx("flex shrink-0 items-center justify-center rounded-xl", small ? "size-8" : "size-9", tone.badge)}>
          <IconCmp className="size-[18px]" aria-hidden />
        </span>
      </div>
      <p className={cx(small ? "mt-1 text-2xl" : "mt-2 text-3xl", "font-bold tracking-tight tabular-nums text-gray-900")}>{value}</p>
      {progress !== undefined && (
        <div className={cx("mt-3 h-1.5 overflow-hidden rounded-full", tone.track)}>
          <div className={cx("h-full rounded-full", tone.bar)} style={{ width: `${Math.max(0, Math.min(100, progress))}%` }} />
        </div>
      )}
      {sub && (
        <p className={cx(progress !== undefined ? "mt-1.5" : "mt-1", "flex items-center gap-1.5 text-xs", pulse ? `${tone.accent} font-medium` : "text-gray-500")}>
          {pulse && (
            <span className="relative flex size-1.5">
              <span className={cx("absolute inline-flex size-full animate-ping rounded-full opacity-60", tone.bar)} />
              <span className={cx("relative inline-flex size-1.5 rounded-full", tone.bar)} />
            </span>
          )}
          {sub}
        </p>
      )}
    </>
  );
  return url ? <Link href={url} className={className}>{body}</Link> : <div className={className}>{body}</div>;
}

/** A row of compact stat tiles above a list page. */
export function StatRow({ tiles }: { tiles: StatTileProps[] }) {
  const cols = ["", "xl:grid-cols-1", "xl:grid-cols-2", "xl:grid-cols-3", "xl:grid-cols-4"][Math.min(4, Math.max(1, tiles.length))];
  return (
    <div className={cx("grid grid-cols-2 gap-4", cols)}>
      {tiles.map((t) => (
        <StatTile key={t.label} {...t} size="sm" />
      ))}
    </div>
  );
}
