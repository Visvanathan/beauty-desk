import { formatINR } from "@/lib/money";
import type { ColumnKind, ReportTable } from "@/modules/insights/reports";
import { Card, cx } from "@/components/ui";

function cell(v: string | number, kind: ColumnKind) {
  if (typeof v !== "number") return v;
  if (kind === "money") return formatINR(v);
  if (kind === "percent") return `${v}%`;
  return v.toLocaleString("en-IN");
}

/** One report table with its totals row, as on screen and in print. */
export function ReportTableCard({ table }: { table: ReportTable }) {
  return (
    <Card title={table.title} description={table.description} bodyClassName="p-0 overflow-x-auto" className="break-inside-avoid">
      {table.rows.length === 0 ? (
        <p className="px-6 py-5 text-sm text-gray-500">Nothing in this period.</p>
      ) : (
        <table className="min-w-full text-sm">
          <thead className="text-left text-xs text-gray-500">
            <tr>
              {table.columns.map((c, i) => (
                <th key={i} className={cx("px-4 py-2 font-medium first:pl-6 last:pr-6", c.kind !== "text" && "text-right")}>{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-950/5">
            {table.rows.map((r, i) => (
              <tr key={i}>
                {r.map((v, j) => {
                  const kind = table.columns[j]?.kind ?? "text";
                  return (
                    <td key={j} className={cx("px-4 py-2 first:pl-6 last:pr-6", kind !== "text" && "text-right tabular-nums", j === 0 ? "text-gray-950" : "text-gray-700", typeof v === "number" && v < 0 && "text-red-600")}>
                      {cell(v, kind)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          {table.totals && (
            <tfoot className="border-t border-gray-200 bg-gray-50 font-semibold">
              <tr>
                {table.totals.map((v, j) => {
                  const kind = table.columns[j]?.kind ?? "text";
                  return <td key={j} className={cx("px-4 py-2 first:pl-6 last:pr-6", kind !== "text" && "text-right tabular-nums")}>{cell(v, kind)}</td>;
                })}
              </tr>
            </tfoot>
          )}
        </table>
      )}
    </Card>
  );
}
