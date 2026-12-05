import { toCsv } from "@/modules/crm/csv";
import type { ReportTable } from "./reports";

/** Report tables as one CSV: each table under its title, with its totals row, a blank line between. */
export function reportCsv(title: string, subtitle: string, tables: ReportTable[]): string {
  const rows: unknown[][] = [[title], [subtitle], []];
  for (const t of tables) {
    const tidy = (r: (string | number)[]) => r.map((v) => (typeof v === "number" ? Math.round(v * 100) / 100 : v));
    rows.push([t.title], t.columns.map((c) => c.label), ...t.rows.map(tidy));
    if (t.totals) rows.push(tidy(t.totals));
    rows.push([]);
  }
  return toCsv(rows);
}

/** A CSV download (with a byte-order mark so Excel reads Tamil and other non-English names). */
export function csvResponse(csv: string, filename: string): Response {
  return new Response(`\uFEFF${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename.replace(/[^\w.-]/g, "_")}"`,
      "Cache-Control": "no-store",
    },
  });
}
