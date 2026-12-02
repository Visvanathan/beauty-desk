"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { isIsoDate, todayIso, zonedToUtc } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { requireStaff } from "@/modules/team/access";
import { audit } from "@/modules/audit/log";
import { TIMINGS } from "./labels";
import { IMPORT_FIELDS, checkRow, matchByName, splitList, type ImportField, type MappedRow } from "./csv";
import { pickRoundRobin } from "./rules";
import { assignableStaff, canAssign, counsellors, getStages, notify } from "./service";

const MAX_IMPORT_ROWS = 2000;

export type ImportResult = {
  ok?: boolean;
  error?: string;
  created?: number;
  updated?: number;
  skipped?: number;
  problems?: { row: number; error: string }[];
};

type Options = {
  fileName: string;
  type: "ACADEMY" | "PARLOUR";
  sourceId: number;
  /** skip: leave existing leads alone; update: fill in their details from the file */
  duplicates: "skip" | "update";
  /** "rule" = round robin, "none" = unassigned, or a staff id */
  owner: string;
  /** first follow-up day for the new leads (YYYY-MM-DD) */
  followUpOn: string;
};

const FIELDS = Object.keys(IMPORT_FIELDS) as ImportField[];

/**
 * Import leads from a CSV that the browser has already read and mapped to lead fields
 * (docs/modules/03-enquiries-crm.md § 3). Every value is checked again here. A phone that already
 * has a lead is skipped or updated, never duplicated; the same phone twice in the file counts once.
 * Rows are numbered as in the file (row 1 = the header).
 */
export async function importLeads(rows: MappedRow[], o: Options): Promise<ImportResult> {
  const me = await requireStaff("enquiries.edit");
  if (!canAssign(me)) return { error: "Ask a manager to import leads." };
  if (!Array.isArray(rows) || !rows.length) return { error: "The file has no rows to import." };
  if (rows.length > MAX_IMPORT_ROWS) return { error: `Import up to ${MAX_IMPORT_ROWS} rows at a time. Split the file and import each part.` };

  const settings = await getSettings();
  const tz = settings.timezone;
  const type = o.type === "PARLOUR" ? "PARLOUR" : "ACADEMY";
  const [sources, courses, pipeline, staff] = await Promise.all([
    db.leadSource.findMany({ select: { id: true, name: true } }),
    db.course.findMany({ where: { status: { not: "ARCHIVED" } }, select: { id: true, name: true, code: true } }),
    getStages(type),
    assignableStaff(),
  ]);
  const defaultSource = sources.find((s) => s.id === Number(o.sourceId));
  if (!defaultSource) return { error: "Choose the source for leads that don't say where they came from." };
  if (!pipeline.first) return { error: "No stages in this pipeline. Add them in Settings → Pipeline." };
  const fixedOwner = o.owner !== "rule" && o.owner !== "none" ? staff.find((s) => s.id === Number(o.owner)) : null;
  if (o.owner !== "rule" && o.owner !== "none" && !fixedOwner) return { error: "Choose who gets the leads." };
  const followDay = isIsoDate(o.followUpOn) ? o.followUpOn : todayIso(tz);
  const nextFollowUpAt = zonedToUtc(followDay, "10:00", tz);

  // clean each row; keep only known fields and short values
  const problems: { row: number; error: string }[] = [];
  const checked = rows.map((raw, i) => {
    const row: MappedRow = {};
    for (const f of FIELDS) if (typeof raw?.[f] === "string" && raw[f]!.trim()) row[f] = raw[f]!.trim().slice(0, f === "note" ? 2000 : 191);
    const c = checkRow(row);
    if (!c.ok) problems.push({ row: i + 2, error: c.error });
    return { line: i + 2, c };
  });
  const valid = checked.filter((x): x is { line: number; c: Extract<ReturnType<typeof checkRow>, { ok: true }> } => x.c.ok);

  // the same phone twice in the file: the first row wins
  const seen = new Set<string>();
  let skipped = 0;
  const unique = valid.filter((x) => {
    if (seen.has(x.c.phone)) {
      problems.push({ row: x.line, error: "Same phone as an earlier row" });
      skipped++;
      return false;
    }
    seen.add(x.c.phone);
    return true;
  });

  const existing = new Map(
    (await db.lead.findMany({ where: { type, phone: { in: unique.map((x) => x.c.phone) } }, select: { id: true, phone: true, name: true, tags: true, courses: { select: { courseId: true } } } })).map((l) => [l.phone!, l]),
  );

  // round robin worked out up front, so a big file is shared out evenly; the counter moves once at the end
  const rrKey = "crm:round_robin";
  const rrList = o.owner === "rule" && settings.enquiry_assignment !== "manual" ? await counsellors() : [];
  let rrLast = (await db.counter.findUnique({ where: { key: rrKey } }))?.value || null;
  const nextOwner = () => {
    if (fixedOwner) return fixedOwner.id;
    if (!rrList.length) return null;
    const id = pickRoundRobin(rrList, rrLast, new Date());
    rrLast = id;
    return id;
  };

  const stageFor = (name: string | undefined) => {
    const s = matchByName(pipeline.open, name);
    return s ?? pipeline.first!;
  };
  const via = `CSV import “${o.fileName.slice(0, 80)}” by ${me.name}`;
  let created = 0;
  let updated = 0;
  const given = new Map<number, number>();

  for (const { line, c } of unique) {
    const r = c.row;
    const courseIds = type === "ACADEMY" ? [...new Set(splitList(r.course).map((v) => matchByName(courses, v)?.id).filter((id): id is number => !!id))] : [];
    const source = matchByName(sources, r.source) ?? defaultSource;
    const timing = TIMINGS.find((t) => t.toLowerCase() === r.preferredTiming?.toLowerCase()) ?? r.preferredTiming?.slice(0, 40) ?? null;
    const tags = splitList(r.tags).slice(0, 10);
    const found = existing.get(c.phone);

    try {
      if (found) {
        if (o.duplicates === "skip") {
          skipped++;
          continue;
        }
        await db.lead.update({
          where: { id: found.id },
          data: {
            ...(r.name && (found.name === "Imported lead" || !found.name) && { name: c.name }),
            ...(c.email && { email: c.email }),
            ...(r.city && { city: r.city.slice(0, 80) }),
            ...(c.altPhone && { altPhone: c.altPhone }),
            ...(timing && { preferredTiming: timing }),
            ...(r.subSource && { subSource: r.subSource.slice(0, 120) }),
            ...(tags.length && { tags: [...new Set([...found.tags, ...tags])].slice(0, 10) }),
            lastActivityAt: new Date(),
            courses: { createMany: { data: courseIds.filter((id) => !found.courses.some((x) => x.courseId === id)).map((courseId) => ({ courseId })), skipDuplicates: true } },
            activities: {
              create: [
                { kind: "SYSTEM" as const, staffId: me.id, body: `Details updated from ${via}.` },
                ...(r.note ? [{ kind: "NOTE" as const, staffId: me.id, body: r.note }] : []),
              ],
            },
          },
        });
        updated++;
      } else {
        const ownerId = nextOwner();
        await db.lead.create({
          data: {
            type,
            name: c.name,
            phone: c.phone,
            altPhone: c.altPhone,
            email: c.email,
            city: r.city?.slice(0, 80) ?? null,
            sourceId: source.id,
            subSource: r.subSource?.slice(0, 120) ?? null,
            stageId: stageFor(r.stage).id,
            ownerId,
            nextFollowUpAt,
            preferredTiming: timing,
            tags,
            createdById: me.id,
            courses: { create: courseIds.map((courseId) => ({ courseId })) },
            activities: {
              create: [
                { kind: "SYSTEM" as const, staffId: me.id, body: `New enquiry via ${via}.` },
                ...(r.note ? [{ kind: "NOTE" as const, staffId: me.id, body: r.note }] : []),
              ],
            },
          },
        });
        if (ownerId) given.set(ownerId, (given.get(ownerId) ?? 0) + 1);
        created++;
      }
    } catch (e) {
      console.error("[import] row", line, e);
      problems.push({ row: line, error: "Couldn't be saved" });
    }
  }

  if (rrList.length && rrLast) await db.counter.upsert({ where: { key: rrKey }, update: { value: rrLast }, create: { key: rrKey, value: rrLast } });
  for (const [staffId, n] of given) {
    if (staffId !== me.id) await notify(staffId, { title: `${n} imported lead${n === 1 ? "" : "s"} given to you`, body: `First follow-up on ${followDay}.`, url: "/admin/enquiries?owner=me" });
  }
  await audit({ staffId: me.id, action: "lead.imported", entity: "lead", changes: { file: o.fileName, type, created, updated, skipped, problems: problems.length } });
  revalidatePath("/admin/enquiries", "layout");
  return { ok: true, created, updated, skipped, problems: problems.sort((a, b) => a.row - b.row).slice(0, 100) };
}
