import * as z from "zod";
import { db } from "@/lib/db";
import { like } from "@/lib/search";
import type { Prisma } from "@/generated/prisma/client";
import { leadWhere } from "@/modules/crm/service";
import { quickAddLead } from "@/modules/crm/actions";
import { act, appRoute, body, formOf, meta, paging } from "@/modules/mobile/api";
import { leadInclude, leadRow } from "@/modules/mobile/present";

const PER_PAGE = 30;

/** Course enquiries the staff member may see: ?q= (name / phone), ?stage=<id>, ?mine=1, ?page=. */
export const GET = appRoute("enquiries.view", async ({ me, url }) => {
  const q = url.searchParams.get("q")?.trim().slice(0, 60) ?? "";
  const digits = q.replace(/\D/g, "");
  const stageId = Number(url.searchParams.get("stage")) || null;
  const where: Prisma.LeadWhereInput = {
    AND: [
      leadWhere(me),
      { type: "ACADEMY" },
      ...(q ? [{ OR: [{ name: like(q) }, ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : [])] }] : []),
      ...(stageId ? [{ stageId }] : []),
      ...(url.searchParams.get("mine") === "1" ? [{ ownerId: me.id }] : []),
    ],
  };
  const { page, skip, take } = paging(url, PER_PAGE);
  const [rows, total] = await Promise.all([db.lead.findMany({ where, include: leadInclude, orderBy: { createdAt: "desc" }, skip, take }), db.lead.count({ where })]);
  return { data: rows.map(leadRow), meta: meta(page, PER_PAGE, total) };
});

/** Quick add (phone first). A phone that already has a lead returns that lead instead. */
export const POST = appRoute("enquiries.edit", async ({ request }) => {
  const b = await body(
    request,
    z.object({
      name: z.string().max(120),
      phone: z.string().max(30),
      source_id: z.number().int().positive(),
      course_id: z.number().int().positive().nullish(),
      note: z.string().max(2000).nullish(),
    }),
  );
  const r = await act(() => quickAddLead(undefined, formOf({ name: b.name, phone: b.phone, sourceId: b.source_id, courseId: b.course_id, note: b.note, ownerId: "me" })));
  const m = /\/admin\/enquiries\/(\d+)\?added=(\w+)/.exec(r.redirect ?? "");
  return { ok: true, lead_id: m ? Number(m[1]) : null, result: m?.[2] ?? null, message: m?.[2] === "created" ? "Enquiry added." : "This phone already has an enquiry." };
});
