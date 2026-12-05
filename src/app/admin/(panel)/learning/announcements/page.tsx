import type { Metadata } from "next";
import { MegaphoneIcon, PencilSquareIcon, PlusIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatDay, isoDate, zonedIsoDate } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { can, requireStaff } from "@/modules/team/access";
import { deleteAnnouncement, saveAnnouncement } from "@/modules/learning/admin-actions";
import { Badge, Checkbox, Field, Input, PageHeader, Select, Table, Textarea } from "@/components/ui";
import { ActionModal } from "@/components/admin/action-modal";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { learningNav } from "../nav";

export const metadata: Metadata = { title: "Announcements" };

type Row = Awaited<ReturnType<typeof db.announcement.findMany>>[number];
type Options = { courses: { id: number; name: string }[]; batches: { id: number; name: string; course: { name: string } }[] };

/** Announcements in the student portal (docs/modules/02-online-learning.md § 5): to everyone, a course's students or a batch. */
export default async function AnnouncementsPage() {
  const me = await requireStaff("learning.view");
  const edit = can(me, "learning.edit");
  const [rows, courses, batches, settings] = await Promise.all([
    db.announcement.findMany({ orderBy: [{ publishedAt: { sort: "desc", nulls: "first" } }, { id: "desc" }], take: 200, include: { course: { select: { name: true } }, batch: { select: { name: true } } } }),
    db.course.findMany({ where: { status: { not: "ARCHIVED" } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.batch.findMany({ where: { status: { in: ["PLANNED", "OPEN", "RUNNING"] } }, orderBy: { startDate: "desc" }, select: { id: true, name: true, course: { select: { name: true } } } }),
    getSettings(),
  ]);
  const opts = { courses, batches };
  const now = new Date();

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Online learning", href: "/admin/learning" }, { label: "Announcements" }]}
        title="Announcements"
        description="Shown on the student portal's home and My courses pages."
        actions={edit && <ActionModal label="New announcement" icon={<PlusIcon className="size-5" />} title="New announcement" submitLabel="Save" slideOver action={saveAnnouncement.bind(null, null)}><Fields opts={opts} /></ActionModal>}
      />
      <ClusterLayout items={await learningNav()}>
        <Table head={["Announcement", "For", "Status", ""]} empty={rows.length ? undefined : "No announcements yet"} emptyIcon={MegaphoneIcon}>
          {rows.map((a) => {
            const ended = a.endsAt && a.endsAt <= now;
            return (
              <tr key={a.id} className={a.publishedAt && !ended ? "" : "opacity-70"}>
                <td className="max-w-md">
                  <p className="font-medium">{a.title}</p>
                  <p className="line-clamp-2 text-xs text-gray-500">{a.body}</p>
                </td>
                <td className="text-gray-600">{a.batch ? `Batch ${a.batch.name}` : a.course ? a.course.name : "Everyone"}</td>
                <td>
                  {!a.publishedAt ? <Badge>draft</Badge> : ended ? <Badge tone="gray">ended</Badge> : <Badge tone="green">live</Badge>}
                  {a.publishedAt && <p className="mt-1 text-xs text-gray-500">{formatDay(zonedIsoDate(a.publishedAt, settings.timezone), { year: true })}{a.endsAt ? ` → ${formatDay(isoDate(a.endsAt), { year: true })}` : ""}</p>}
                </td>
                <td className="text-right">
                  {edit && (
                    <div className="flex items-center justify-end gap-1">
                      <ActionModal label="Edit" iconOnly icon={<PencilSquareIcon className="size-5" />} title="Edit announcement" submitLabel="Save" slideOver action={saveAnnouncement.bind(null, a.id)}><Fields opts={opts} a={a} /></ActionModal>
                      <ActionModal label="Delete" variant="link" title="Delete this announcement?" submitLabel="Delete" submitVariant="danger" action={deleteAnnouncement.bind(null, a.id)} />
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </Table>
      </ClusterLayout>
    </>
  );
}

function Fields({ opts, a }: { opts: Options; a?: Row }) {
  const audience = a?.batchId ? `batch:${a.batchId}` : a?.courseId ? `course:${a.courseId}` : "all";
  return (
    <div className="space-y-4">
      <Field label="Title"><Input name="title" defaultValue={a?.title} required maxLength={160} /></Field>
      <Field label="Message"><Textarea name="body" rows={6} defaultValue={a?.body} required maxLength={4000} /></Field>
      <Field label="Who sees it">
        <Select name="audience" defaultValue={audience}>
          <option value="all">Every student</option>
          <optgroup label="Students of a course">
            {opts.courses.map((c) => <option key={c.id} value={`course:${c.id}`}>{c.name}</option>)}
          </optgroup>
          {opts.batches.length > 0 && (
            <optgroup label="One batch">
              {opts.batches.map((b) => <option key={b.id} value={`batch:${b.id}`}>{b.name} · {b.course.name}</option>)}
            </optgroup>
          )}
        </Select>
      </Field>
      <Field label="Hide after" help="Blank = keep showing"><Input name="endsAt" type="date" defaultValue={a?.endsAt ? isoDate(a.endsAt) : ""} /></Field>
      <Checkbox name="publish" label="Publish now" defaultChecked={a ? Boolean(a.publishedAt) : true} />
    </div>
  );
}
