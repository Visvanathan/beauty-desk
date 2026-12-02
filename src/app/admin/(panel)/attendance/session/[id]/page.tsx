import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckIcon, LockClosedIcon, PencilSquareIcon, PlayIcon, UsersIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatDay, formatTime, zonedIsoDate } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { can, requireStaff } from "@/modules/team/access";
import { batchWhere } from "@/modules/batches/service";
import { MARK_METHOD, MARK_STATUS, registerState, type MarkStatus } from "@/modules/attendance/rules";
import { expectedEnrolments, onLeave, registerConfig } from "@/modules/attendance/service";
import { closeAttendance, markRestPresent, saveMark, scanCardForSession, startAttendance } from "@/modules/attendance/actions";
import { Alert, Badge, Card, Field, PageHeader, Select, Table, Textarea } from "@/components/ui";
import { ActionModal } from "@/components/admin/action-modal";
import { ClassScreen } from "@/components/attendance/class-screen";
import { CardScanner } from "@/components/attendance/card-scanner";

export const metadata: Metadata = { title: "Register" };

const STATE = {
  open: { label: "Attendance open", tone: "green" },
  closed: { label: "Register closed", tone: "gray" },
  not_open: { label: "Not started", tone: "amber" },
  cancelled: { label: "Cancelled", tone: "red" },
} as const;

/**
 * One class's register (docs/QR-LOGIN.md § 8): start attendance, the class QR for the projector,
 * ID card scanning, the manual register, and close. Changes after closing need the override and a reason.
 */
export default async function RegisterPage({ params }: PageProps<"/admin/attendance/session/[id]">) {
  const me = await requireStaff("attendance.view");
  const id = Number((await params).id);
  const s = Number.isSafeInteger(id)
    ? await db.classSession.findFirst({
        where: { id, batch: batchWhere(me) },
        include: {
          batch: { select: { id: true, name: true, course: { select: { name: true } }, branch: { select: { name: true } } } },
          trainer: { select: { staff: { select: { name: true } } } },
          classroom: { select: { name: true } },
          topic: { select: { title: true } },
        },
      })
    : null;
  if (!s) notFound();

  const settings = await getSettings();
  const tz = settings.timezone;
  const now = new Date();
  const state = registerState(s, registerConfig(settings), now);
  const canEdit = can(me, "attendance.edit");
  const canOverride = can(me, "attendance.delete");
  const day = zonedIsoDate(s.startAt, tz);

  const [expected, marks] = await Promise.all([
    expectedEnrolments(s),
    db.attendance.findMany({ where: { classSessionId: s.id }, include: { enrolment: { select: { id: true, studentId: true, student: { select: { id: true, name: true, admissionNo: true } } } } } }),
  ]);
  const leave = await onLeave(day, expected);
  const markBy = new Map(marks.map((m) => [m.enrolmentId, m]));
  // everyone expected, plus anyone marked who has since left the batch
  const rows = [
    ...expected.map((e) => ({ enrolmentId: e.id, student: e.student })),
    ...marks.filter((m) => !expected.some((e) => e.id === m.enrolmentId)).map((m) => ({ enrolmentId: m.enrolmentId, student: m.enrolment.student })),
  ];
  const staffIds = [...new Set(marks.flatMap((m) => [m.markedById, m.changedById]).filter((x): x is number => !!x))];
  const staffNames = new Map((await db.staff.findMany({ where: { id: { in: staffIds } }, select: { id: true, name: true } })).map((x) => [x.id, x.name]));
  const count = (st: MarkStatus[]) => marks.filter((m) => st.includes(m.status)).length;
  const unmarked = rows.filter((r) => !markBy.has(r.enrolmentId)).length;
  const editable = canEdit && (state === "open" || state === "not_open" || (state === "closed" && canOverride));
  const title = `${s.batch.name}`;
  const when = `${formatDay(day)} · ${formatTime(s.startAt, tz)}–${formatTime(s.endAt, tz)}`;

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Attendance", href: `/admin/attendance?date=${day}` }, { label: s.batch.name }]}
        title={title}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base">
            <Badge tone={STATE[state].tone}>{STATE[state].label}</Badge>
            <span>{s.batch.course.name}</span>
            <span className="text-gray-400">·</span>
            <span>{when}</span>
            {s.trainer && (
              <>
                <span className="text-gray-400">·</span>
                <span>{s.trainer.staff.name}</span>
              </>
            )}
            {s.classroom && (
              <>
                <span className="text-gray-400">·</span>
                <span>{s.classroom.name}</span>
              </>
            )}
          </span>
        }
        actions={
          canEdit && (
            <>
              {state === "not_open" && <ActionModal label="Start attendance" icon={<PlayIcon />} variant="primary" title="Start attendance?" description="The class QR appears on this screen. Students scan it with their signed-in phones." submitLabel="Start" action={startAttendance.bind(null, s.id)} />}
              {state === "open" && (
                <ActionModal
                  label="Close register"
                  icon={<LockClosedIcon />}
                  title="Close the register?"
                  description={unmarked ? `${unmarked} student${unmarked === 1 ? " has" : "s have"} no mark and will be marked absent (or on leave if it was approved). Changes after closing need a reason.` : "Everyone has a mark. Changes after closing need a reason."}
                  submitLabel="Close register"
                  action={closeAttendance.bind(null, s.id)}
                />
              )}
            </>
          )
        }
      />

      <div className="space-y-6">
        {state === "cancelled" && <Alert tone="amber">This class was cancelled{s.cancelReason ? `: ${s.cancelReason}` : "."} Cancelled classes don&apos;t count towards attendance.</Alert>}
        {state === "open" && <ClassScreen sessionId={s.id} title={title} subtitle={`${s.batch.course.name} · ${when}`} showLink={process.env.QR_DEV_SHOW_LINK === "1" && process.env.NODE_ENV !== "production"} />}

        {canEdit && (state === "open" || state === "not_open") && (
          <Card title="Scan ID cards" description="For a queue at the door: scan each card with the camera or a USB scanner. Scanning starts attendance if it isn't started.">
            <CardScanner action={scanCardForSession.bind(null, s.id)} photoUrl="/admin/students/{id}/file?photo" />
          </Card>
        )}

        <Table
          head={["Student", "Mark", "How", "Time", ""]}
          empty={rows.length ? undefined : "No students in this batch"}
          emptyIcon={UsersIcon}
          toolbar={
            <div className="flex w-full flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-gray-600">
                <b>{count(["PRESENT"])}</b> present · <b>{count(["LATE"])}</b> late · <b>{count(["ABSENT"])}</b> absent · <b>{count(["LEAVE"])}</b> leave{count(["EXCUSED"]) ? <> · <b>{count(["EXCUSED"])}</b> excused</> : null}
                {unmarked > 0 && state !== "closed" && <> · <span className="text-amber-700">{unmarked} not marked</span></>}
              </p>
              {canEdit && unmarked > 0 && (state === "open" || state === "not_open") && (
                <ActionModal label="Mark the rest present" icon={<CheckIcon />} title="Mark the rest present?" description={`${unmarked} student${unmarked === 1 ? "" : "s"} with no mark will be marked present. Use this when phones or the internet are down, then change anyone who isn't here.`} submitLabel="Mark present" action={markRestPresent.bind(null, s.id)} />
              )}
            </div>
          }
        >
          {rows.map((r) => {
            const m = markBy.get(r.enrolmentId);
            const st = m ? MARK_STATUS[m.status] : null;
            return (
              <tr key={r.enrolmentId} className="hover:bg-gray-50">
                <td>
                  <Link href={`/admin/students/${r.student.id}?tab=attendance`} className="font-medium hover:text-primary-600">{r.student.name}</Link>
                  <p className="text-xs text-gray-500">{r.student.admissionNo}{!m && leave.has(r.enrolmentId) ? " · on approved leave" : ""}</p>
                </td>
                <td>{st ? <Badge tone={st.tone}>{st.label}</Badge> : <span className="text-gray-400">—</span>}</td>
                <td className="text-gray-600">
                  {m ? MARK_METHOD[m.method] : "—"}
                  {m?.markedById && <p className="text-xs text-gray-400">{staffNames.get(m.markedById)}</p>}
                  {m?.changedReason && (
                    <p className="max-w-64 truncate text-xs text-violet-700" title={m.changedReason}>
                      Changed{m.changedById ? ` by ${staffNames.get(m.changedById) ?? "staff"}` : ""}: {m.changedReason}
                    </p>
                  )}
                </td>
                <td className="tabular-nums text-gray-600">{m ? formatTime(m.markedAt, tz) : "—"}</td>
                <td className="text-right">
                  {editable && (
                    <ActionModal
                      label={m ? "Change" : "Mark"}
                      icon={<PencilSquareIcon />}
                      iconOnly
                      title={`${r.student.name}`}
                      description={state === "closed" ? "The register is closed. The change and your reason are kept in the log." : undefined}
                      submitLabel="Save"
                      action={saveMark.bind(null, s.id, r.enrolmentId)}
                    >
                      <div className="space-y-4">
                        <Field label="Mark" htmlFor={`status-${r.enrolmentId}`}>
                          <Select id={`status-${r.enrolmentId}`} name="status" defaultValue={m?.status ?? (leave.has(r.enrolmentId) ? "LEAVE" : "PRESENT")}>
                            {(Object.keys(MARK_STATUS) as MarkStatus[]).map((k) => (
                              <option key={k} value={k}>{MARK_STATUS[k].label}</option>
                            ))}
                          </Select>
                        </Field>
                        {state === "closed" && (
                          <Field label="Reason" htmlFor={`reason-${r.enrolmentId}`}>
                            <Textarea id={`reason-${r.enrolmentId}`} name="reason" rows={2} required minLength={3} />
                          </Field>
                        )}
                      </div>
                    </ActionModal>
                  )}
                </td>
              </tr>
            );
          })}
        </Table>
        {state === "closed" && !canOverride && canEdit && <p className="text-sm text-gray-500">The register is closed. Changing a closed register needs the &ldquo;Change closed registers&rdquo; permission.</p>}
        {s.topic && <p className="text-sm text-gray-500">Topic: {s.topic.title}</p>}
      </div>
    </>
  );
}
