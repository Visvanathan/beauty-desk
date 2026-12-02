import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDaysIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatDay, formatTime, zonedIsoDate } from "@/lib/dates";
import { toNumber } from "@/lib/money";
import { getSetting } from "@/modules/settings/service";
import { can, requireStaff } from "@/modules/team/access";
import { BATCH_STATUS } from "@/modules/batches/labels";
import { Alert, Badge, Card, PageHeader } from "@/components/ui";
import { TrainerForm } from "./trainer-form";

export const metadata: Metadata = { title: "Trainer" };

export default async function TrainerPage({ params, searchParams }: PageProps<"/admin/trainers/[staffId]">) {
  const me = await requireStaff("batches.view");
  const staffId = Number((await params).staffId);
  const sp = await searchParams;
  // trainers who only see their own records may open only their own profile
  if (me.role.ownRecordsOnly && !can(me, "batches.edit") && staffId !== me.id) notFound();

  const staff = Number.isInteger(staffId)
    ? await db.staff.findUnique({
        where: { id: staffId },
        include: {
          role: { select: { name: true } },
          trainer: {
            include: {
              courses: { select: { courseId: true } },
              batches: { include: { batch: { select: { id: true, name: true, status: true, startDate: true } } } },
              sessions: {
                where: { status: "SCHEDULED", startAt: { gte: new Date() } },
                orderBy: { startAt: "asc" },
                take: 8,
                include: { batch: { select: { id: true, name: true } } },
              },
            },
          },
        },
      })
    : null;
  if (!staff) notFound();

  const [courses, tz] = await Promise.all([
    db.course.findMany({ where: { status: { not: "ARCHIVED" }, mode: { not: "ONLINE" } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    getSetting("timezone"),
  ]);
  const t = staff.trainer;
  const canEdit = can(me, "batches.edit");

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Trainers", href: "/admin/trainers" }, { label: staff.name }]}
        title={staff.name}
        description={`${staff.role.name}${t ? "" : " · no trainer profile yet"}`}
      />
      {sp.created === "1" && <div className="mb-6"><Alert tone="green">Trainer profile created. They can now be given batches.</Alert></div>}
      {!t && !canEdit && <Alert tone="amber">This person has no trainer profile yet.</Alert>}

      {t && (
        <div className="mb-6 grid gap-6 lg:grid-cols-2">
          <Card icon={CalendarDaysIcon} title="Next classes">
            {t.sessions.length === 0 ? (
              <p className="text-sm text-gray-500">No upcoming classes.</p>
            ) : (
              <ul className="divide-y divide-gray-950/5 text-sm">
                {t.sessions.map((s) => (
                  <li key={s.id} className="flex justify-between gap-3 py-2">
                    <Link href={`/admin/batches/${s.batch.id}`} className="truncate hover:text-primary-600">{s.batch.name}</Link>
                    <span className="shrink-0 tabular-nums text-gray-500">{formatDay(zonedIsoDate(s.startAt, tz), { year: false })} · {formatTime(s.startAt, tz)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Batches">
            {t.batches.length === 0 ? (
              <p className="text-sm text-gray-500">Not on any batch yet.</p>
            ) : (
              <ul className="divide-y divide-gray-950/5 text-sm">
                {t.batches.map((b) => (
                  <li key={b.batchId} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0">
                      <Link href={`/admin/batches/${b.batch.id}`} className="block truncate hover:text-primary-600">{b.batch.name}</Link>
                      <span className="text-xs text-gray-500">{b.role === "LEAD" ? "Lead" : "Assistant"} · from {formatDay(b.batch.startDate, { weekday: false })}</span>
                    </span>
                    <Badge tone={BATCH_STATUS[b.batch.status].tone}>{BATCH_STATUS[b.batch.status].label}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {(t || canEdit) && (
        <TrainerForm
          staffId={staff.id}
          name={staff.name}
          readOnly={!canEdit}
          canSeePay={can(me, "dashboard.view") || staffId === me.id}
          courses={courses}
          trainer={
            t
              ? {
                  photo: staff.photo,
                  signature: t.signature,
                  bio: t.bio,
                  specialisations: t.specialisations,
                  experienceYears: t.experienceYears,
                  instagram: t.instagram,
                  showOnSite: t.showOnSite,
                  payType: t.payType,
                  payAmount: toNumber(t.payAmount),
                  isActive: t.isActive,
                  courseIds: t.courses.map((c) => c.courseId),
                }
              : undefined
          }
        />
      )}
    </>
  );
}
