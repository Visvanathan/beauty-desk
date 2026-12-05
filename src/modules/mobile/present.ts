import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { formatPhone } from "@/modules/crm/rules";

/** Shapes the app reads; shared by list and detail endpoints. Times are ISO strings, money is rupees. */

export const classInclude = {
  batch: { select: { id: true, name: true, course: { select: { name: true } }, branch: { select: { name: true } } } },
  trainer: { select: { staff: { select: { name: true } } } },
  classroom: { select: { name: true } },
  topic: { select: { title: true } },
} satisfies Prisma.ClassSessionInclude;

export function classRow(s: Prisma.ClassSessionGetPayload<{ include: typeof classInclude }>, state: string) {
  return {
    id: s.id,
    starts_at: s.startAt.toISOString(),
    ends_at: s.endAt.toISOString(),
    batch: { id: s.batch.id, name: s.batch.name },
    course: s.batch.course.name,
    branch: s.batch.branch.name,
    trainer: s.trainer?.staff?.name ?? null,
    classroom: s.classroom?.name ?? null,
    topic: s.topic?.title ?? s.topicCovered ?? null,
    status: s.status,
    register: state,
  };
}

export const leadInclude = {
  stage: { select: { id: true, name: true, isWon: true, isLost: true } },
  source: { select: { name: true } },
  owner: { select: { id: true, name: true } },
  courses: { select: { course: { select: { id: true, name: true } } } },
} satisfies Prisma.LeadInclude;

export function leadRow(l: Prisma.LeadGetPayload<{ include: typeof leadInclude }>) {
  return {
    id: l.id,
    name: l.name,
    phone: l.phone,
    phone_display: formatPhone(l.phone),
    stage: l.stage,
    temperature: l.temperature,
    source: l.source.name,
    owner: l.owner,
    courses: l.courses.map((c) => c.course),
    next_follow_up_at: l.nextFollowUpAt?.toISOString() ?? null,
    last_activity_at: l.lastActivityAt?.toISOString() ?? null,
    created_at: l.createdAt.toISOString(),
  };
}

export const appointmentInclude = {
  client: { select: { id: true, name: true, phone: true } },
  service: { select: { id: true, name: true, durationMin: true } },
  stylist: { select: { id: true, name: true } },
  bill: { select: { id: true, total: true } },
} satisfies Prisma.ParlourAppointmentInclude;

export function appointmentRow(a: Prisma.ParlourAppointmentGetPayload<{ include: typeof appointmentInclude }>) {
  return {
    id: a.id,
    starts_at: a.startsAt.toISOString(),
    ends_at: a.endsAt.toISOString(),
    status: a.status,
    client: { ...a.client, phone_display: formatPhone(a.client.phone) },
    service: a.service,
    staff: a.stylist,
    notes: a.notes,
    bill: a.bill ? { number: `P-${a.bill.id}`, total: Number(a.bill.total) } : null,
  };
}
