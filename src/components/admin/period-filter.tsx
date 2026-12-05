import { PERIODS, type Period } from "@/modules/insights/rules";
import { Input, Select } from "@/components/ui";

/** Query string for a period and branch, to carry filters into links and exports. */
export function periodQuery(period: Period, branchId: number | null, extra: Record<string, string> = {}): string {
  return new URLSearchParams({
    period: period.key,
    ...(period.key === "custom" && { from: period.fromIso, to: period.toIso }),
    ...(branchId && { branch: String(branchId) }),
    ...extra,
  }).toString();
}

/** Period (and branch, when there is more than one) picker: a plain GET form, so filters live in the URL. */
export function PeriodFilter({
  period,
  branches,
  branchId,
  hidden = {},
  dates = true,
}: {
  period: Period;
  branches: { id: number; name: string }[];
  branchId: number | null;
  hidden?: Record<string, string>;
  /** false: only the branch picker (for "as of today" views) */
  dates?: boolean;
}) {
  if (!dates && branches.length <= 1) return null;
  return (
    <form className="flex flex-wrap items-end gap-2 text-sm print:hidden">
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {dates && (
        <>
          <Select name="period" defaultValue={period.key} aria-label="Period" className="w-auto">
            {Object.entries(PERIODS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </Select>
          <Input type="date" name="from" defaultValue={period.fromIso} aria-label="From" className="w-40" />
          <Input type="date" name="to" defaultValue={period.toIso} aria-label="To" className="w-40" />
        </>
      )}
      {branches.length > 1 && (
        <Select name="branch" defaultValue={branchId ?? ""} aria-label="Branch" className="w-auto">
          <option value="">All branches</option>
          {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </Select>
      )}
      <button type="submit" className="rounded-lg bg-white px-3 py-2 font-semibold shadow-sm ring-1 ring-gray-950/10 hover:bg-gray-50">Show</button>
      {dates && <span className="text-xs text-gray-500">Dates are used with “Custom”.</span>}
    </form>
  );
}

/** Reads the period from search params. */
export function periodParams(sp: Record<string, string | string[] | undefined>) {
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  return { key: str("period"), custom: { from: str("from"), to: str("to") }, branch: str("branch") };
}
