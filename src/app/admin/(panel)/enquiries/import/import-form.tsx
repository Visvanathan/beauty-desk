"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { ArrowUpTrayIcon, CheckCircleIcon, DocumentArrowDownIcon } from "@heroicons/react/24/outline";
import { IMPORT_FIELDS, applyMapping, checkRow, guessMapping, parseCsv, type ImportField } from "@/modules/crm/csv";
import { importLeads, type ImportResult } from "@/modules/crm/import-actions";
import { Alert, Button, Card, Field, Input, Select, cx } from "@/components/ui";

type Option = { id: number; name: string };

const MAX_ROWS = 2000;
const SAMPLE = "Name,Phone,Email,City,Course,Source,Notes\r\nPriya R,98400 12345,priya@example.com,Anna Nagar,Bridal Makeup,Event / college fest,Met at the college fest stall\r\n";

/**
 * CSV import in three steps: pick a file, check the column mapping and the first rows, import.
 * The file is read in the browser; only the mapped rows go to the server, which checks them again.
 */
export function ImportForm({ sources, staff, bridalOn, today }: { sources: Option[]; staff: Option[]; bridalOn: boolean; today: string }) {
  const [file, setFile] = useState<{ name: string; header: string[]; rows: string[][] } | null>(null);
  const [mapping, setMapping] = useState<(ImportField | "")[]>([]);
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<ImportResult | null>(null);
  const [pending, start] = useTransition();
  const [opts, setOpts] = useState({ type: "ACADEMY" as "ACADEMY" | "PARLOUR", sourceId: String(sources.find((s) => /event|walk|other/i.test(s.name))?.id ?? sources[0]?.id ?? ""), duplicates: "skip" as "skip" | "update", owner: "rule", followUpOn: today });

  const read = async (f: File | undefined) => {
    setError(undefined);
    setResult(null);
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) return setError("The file is bigger than 5 MB. Split it into smaller files.");
    const rows = parseCsv(await f.text());
    if (rows.length < 2) return setError("The file needs a header row and at least one lead. Save the sheet as CSV (comma separated) and try again.");
    const [header, ...data] = rows;
    if (data.length > MAX_ROWS) return setError(`The file has ${data.length} rows. Import up to ${MAX_ROWS} at a time.`);
    const guess = guessMapping(header);
    setFile({ name: f.name, header, rows: data });
    setMapping(guess);
  };

  const mapped = useMemo(() => (file ? file.rows.map((r) => applyMapping(r, mapping)) : []), [file, mapping]);
  const checks = useMemo(() => mapped.map(checkRow), [mapped]);
  const bad = checks.filter((c) => !c.ok).length;
  const hasPhone = mapping.includes("phone");

  const run = () =>
    start(async () => {
      setError(undefined);
      const r = await importLeads(mapped, { fileName: file!.name, ...opts, sourceId: Number(opts.sourceId) });
      if (r.error) setError(r.error);
      else setResult(r);
    });

  if (result?.ok) {
    return (
      <Card>
        <div className="text-center">
          <CheckCircleIcon className="mx-auto size-12 text-green-500" aria-hidden />
          <h2 className="mt-3 text-lg font-semibold text-gray-950">Import finished</h2>
          <p className="mt-1 text-sm text-gray-600">
            {result.created} new · {result.updated} updated · {result.skipped} skipped{result.problems?.length ? ` · ${result.problems.length} with problems` : ""}
          </p>
        </div>
        {!!result.problems?.length && (
          <ul className="mx-auto mt-5 max-h-72 max-w-lg overflow-y-auto rounded-lg bg-gray-50 p-3 text-sm">
            {result.problems.map((p) => (
              <li key={`${p.row}-${p.error}`} className="flex gap-3 py-0.5">
                <span className="w-16 shrink-0 text-gray-500">Row {p.row}</span>
                <span className="text-gray-700">{p.error}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/admin/enquiries" className="rounded-lg bg-primary-600 px-3 py-2 text-sm font-semibold text-white hover:bg-primary-700">See the leads</Link>
          <Button variant="secondary" onClick={() => { setFile(null); setResult(null); }}>Import another file</Button>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {error && <Alert>{error}</Alert>}
      <Card title="1. Choose the file" description="A CSV saved from Excel or Google Sheets (File → Download → CSV). The first row must be the column names. Up to 2,000 leads per file.">
        <div className="flex flex-wrap items-center gap-4">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm font-semibold shadow-sm ring-1 ring-gray-950/10 hover:bg-gray-50">
            <ArrowUpTrayIcon className="size-5" aria-hidden />
            {file ? "Choose another file" : "Choose CSV file"}
            <input type="file" accept=".csv,text/csv,text/plain" className="sr-only" onChange={(e) => read(e.target.files?.[0])} />
          </label>
          {file && <span className="text-sm text-gray-600">{file.name}: {file.rows.length} rows</span>}
          <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(SAMPLE)}`} download="enquiries-sample.csv" className="ml-auto inline-flex items-center gap-1 text-sm text-primary-600 hover:underline">
            <DocumentArrowDownIcon className="size-4" aria-hidden /> Sample file
          </a>
        </div>
      </Card>

      {file && (
        <>
          <Card title="2. Match the columns" description="We guessed from the column names. Phone is needed; everything else is optional. Unknown courses and sources are left blank or use the default below." bodyClassName="p-0">
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="bg-gray-50">
                  <tr>
                    {file.header.map((h, i) => (
                      <th key={i} className="px-3 py-2 text-left align-top font-medium text-gray-700">
                        <p className="mb-1 truncate text-xs text-gray-500" title={h}>{h || `Column ${i + 1}`}</p>
                        <Select
                          aria-label={`Field for ${h}`}
                          value={mapping[i] ?? ""}
                          onChange={(e) => setMapping((m) => m.map((v, j) => (j === i ? (e.target.value as ImportField | "") : v === e.target.value && e.target.value !== "note" ? "" : v)))}
                          className="w-40"
                        >
                          <option value="">Don’t import</option>
                          {Object.entries(IMPORT_FIELDS).map(([k, label]) => (
                            <option key={k} value={k}>{label}</option>
                          ))}
                        </Select>
                      </th>
                    ))}
                    <th className="px-3 py-2 text-left font-medium text-gray-700">Check</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-950/5">
                  {file.rows.slice(0, 5).map((r, ri) => (
                    <tr key={ri}>
                      {file.header.map((_, i) => (
                        <td key={i} className={cx("max-w-48 truncate px-3 py-2", mapping[i] ? "text-gray-950" : "text-gray-400")}>{r[i]}</td>
                      ))}
                      <td className="px-3 py-2 text-xs">{checks[ri]?.ok ? <span className="text-green-700">OK</span> : <span className="text-red-600">{(checks[ri] as { error: string }).error}</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t border-gray-200 px-6 py-3 text-sm text-gray-600">
              {!hasPhone ? <span className="text-red-600">Pick the column that holds the phone number.</span> : bad ? `${file.rows.length - bad} rows ready, ${bad} will be skipped (no valid phone).` : `All ${file.rows.length} rows have a valid phone.`}
            </p>
          </Card>

          <Card title="3. Import settings">
            <div className="grid gap-4 sm:grid-cols-2">
              {bridalOn && (
                <Field label="Pipeline" htmlFor="imp-type">
                  <Select id="imp-type" value={opts.type} onChange={(e) => setOpts({ ...opts, type: e.target.value as "ACADEMY" | "PARLOUR" })}>
                    <option value="ACADEMY">Course enquiries</option>
                    <option value="PARLOUR">Booking requests</option>
                  </Select>
                </Field>
              )}
              <Field label="Source when the file doesn't say" htmlFor="imp-source">
                <Select id="imp-source" value={opts.sourceId} onChange={(e) => setOpts({ ...opts, sourceId: e.target.value })}>
                  {sources.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Numbers that already have a lead" htmlFor="imp-dupes">
                <Select id="imp-dupes" value={opts.duplicates} onChange={(e) => setOpts({ ...opts, duplicates: e.target.value as "skip" | "update" })}>
                  <option value="skip">Skip them</option>
                  <option value="update">Update their details from the file</option>
                </Select>
              </Field>
              <Field label="Give new leads to" htmlFor="imp-owner">
                <Select id="imp-owner" value={opts.owner} onChange={(e) => setOpts({ ...opts, owner: e.target.value })}>
                  <option value="rule">Share out by the assignment rule</option>
                  <option value="none">Nobody (unassigned)</option>
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </Select>
              </Field>
              <Field label="First follow-up on" htmlFor="imp-follow" help="All new leads are due for a call on this day at 10:00.">
                <Input id="imp-follow" type="date" value={opts.followUpOn} onChange={(e) => setOpts({ ...opts, followUpOn: e.target.value })} />
              </Field>
            </div>
            <div className="mt-6 flex justify-end">
              <Button onClick={run} disabled={pending || !hasPhone || bad === file.rows.length} icon={ArrowUpTrayIcon}>
                {pending ? "Importing…" : `Import ${file.rows.length - bad} lead${file.rows.length - bad === 1 ? "" : "s"}`}
              </Button>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
