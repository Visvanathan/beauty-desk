/**
 * CSV import and export for enquiries (docs/modules/03-enquiries-crm.md § 3 Manual and import).
 * Plain functions with no database: the browser parses the file for the preview, the server parses
 * nothing (it gets the mapped rows) but re-checks every value with `mapRow`.
 */
import { normalisePhone } from "./rules";

/**
 * Parse CSV text (RFC 4180: quoted fields, "" for a quote, commas and newlines inside quotes).
 * Also reads semicolon- and tab-separated files, as Excel saves them in some regions.
 * Blank lines are dropped. A byte-order mark at the start is ignored.
 */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.slice(0, src.search(/\r?\n/) === -1 ? src.length : src.search(/\r?\n/));
  const delimiter = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === delimiter) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.map((r) => r.map((f) => f.trim())).filter((r) => r.some((f) => f !== ""));
}

/** One CSV cell, quoted when it needs to be. Cells starting with = + - @ are prefixed so Excel doesn't run them as formulas. */
export function csvCell(value: unknown): string {
  // a number can't carry a formula, so negatives stay plain numbers for Excel
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  let s = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: unknown[][]): string {
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

// ───────────── Column mapping ─────────────

/** Lead fields a CSV column can fill. */
export const IMPORT_FIELDS = {
  name: "Name",
  phone: "Phone",
  altPhone: "Second phone",
  email: "Email",
  city: "City",
  course: "Course",
  source: "Source",
  subSource: "Campaign / sub-source",
  stage: "Stage",
  preferredTiming: "Preferred timing",
  tags: "Tags",
  note: "Notes",
} as const;
export type ImportField = keyof typeof IMPORT_FIELDS;

/** Header words that point to each field, checked in this order. */
const HINTS: [ImportField, RegExp][] = [
  ["altPhone", /(alt|alternate|second|other|2nd).*(phone|mobile|number|no)|whatsapp/i],
  ["phone", /phone|mobile|contact|number|cell|^no\.?$/i],
  ["email", /e-?mail/i],
  ["subSource", /campaign|sub.?source|utm|ad name|event/i],
  ["source", /source|channel|lead from|came from|medium/i],
  ["course", /course|program|interest|class/i],
  ["stage", /stage|status/i],
  ["preferredTiming", /timing|batch|slot|time/i],
  ["city", /city|area|location|place|town/i],
  ["tags", /tags?|label/i],
  ["note", /note|remark|comment|message|query|details/i],
  ["name", /name|student|person|lead/i],
];

/**
 * Guess which column holds which field from the header row. Each field is used once, and a
 * column is given to the first field whose hint matches it. Returns column index → field.
 */
export function guessMapping(header: string[]): (ImportField | "")[] {
  const used = new Set<ImportField>();
  return header.map((h) => {
    const found = HINTS.find(([field, re]) => !used.has(field) && re.test(h));
    if (!found) return "";
    used.add(found[0]);
    return found[0];
  });
}

export type MappedRow = Partial<Record<ImportField, string>>;

/** Apply the column mapping to one data row. Empty cells are left out. */
export function applyMapping(row: string[], mapping: (ImportField | "")[]): MappedRow {
  const out: MappedRow = {};
  mapping.forEach((field, i) => {
    const v = (row[i] ?? "").trim();
    if (!field || !v) return;
    out[field] = out[field] ? `${out[field]} ${v}` : v;
  });
  return out;
}

export type CheckedRow =
  | { ok: true; phone: string; altPhone: string | null; name: string; email: string | null; row: MappedRow }
  | { ok: false; error: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Check one mapped row: a valid phone is required; the name falls back to "Imported lead". */
export function checkRow(row: MappedRow): CheckedRow {
  const phone = normalisePhone(row.phone);
  if (!row.phone) return { ok: false, error: "No phone number" };
  if (!phone) return { ok: false, error: `“${row.phone}” is not a valid phone number` };
  const altPhone = normalisePhone(row.altPhone);
  const email = row.email && EMAIL.test(row.email) ? row.email.toLowerCase().slice(0, 191) : null;
  const name = (row.name ?? "").replace(/\s+/g, " ").trim().slice(0, 120) || "Imported lead";
  return { ok: true, phone, altPhone: altPhone && altPhone !== phone ? altPhone : null, name, email, row };
}

/** Find a list item by name (or code), ignoring case, spaces and punctuation. */
export function matchByName<T extends { name: string; code?: string | null }>(list: T[], value: string | undefined): T | undefined {
  if (!value) return undefined;
  const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const v = key(value);
  if (!v) return undefined;
  const exact = list.find((i) => key(i.name) === v || (i.code && key(i.code) === v));
  if (exact || v.length < 4) return exact;
  // "Bridal" finds "Bridal Makeup", but only when exactly one item matches
  const partial = list.filter((i) => key(i.name).includes(v) || v.includes(key(i.name)));
  return partial.length === 1 ? partial[0] : undefined;
}

/** "a, b; c | d" → ["a", "b", "c", "d"] */
export const splitList = (v: string | undefined) => [...new Set((v ?? "").split(/[,;|]/).map((t) => t.trim()).filter(Boolean))];
