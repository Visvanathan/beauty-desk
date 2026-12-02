import type { Metadata } from "next";
import Link from "next/link";
import { StarIcon } from "@heroicons/react/24/solid";
import { ChatBubbleLeftEllipsisIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { getSettings } from "@/modules/settings/service";
import { can, requireStaff } from "@/modules/team/access";
import { whenLabel } from "@/modules/crm/rules";
import { moderateReview } from "@/modules/learning/admin-actions";
import { Badge, Field, PageHeader, Select, Table, Textarea } from "@/components/ui";
import { ActionModal } from "@/components/admin/action-modal";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { learningNav } from "../nav";

export const metadata: Metadata = { title: "Reviews" };

const TONE = { PENDING: "amber", APPROVED: "green", HIDDEN: "gray" } as const;

/** Reviews (docs/modules/02-online-learning.md § 12): approve before they show on the course page; reply. */
export default async function ReviewsPage({ searchParams }: PageProps<"/admin/learning/reviews">) {
  const me = await requireStaff("learning.view");
  const sp = await searchParams;
  const all = sp.all === "1";
  const tz = (await getSettings()).timezone;
  const rows = await db.review.findMany({
    where: all ? {} : { status: "PENDING" },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { course: { select: { name: true } }, student: { select: { name: true } } },
  });
  const now = new Date();

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Online learning", href: "/admin/learning" }, { label: "Reviews" }]} title="Reviews" description="Students are asked for a rating after half the course. Approved reviews and the average rating show on the course page." />
      <ClusterLayout items={await learningNav()}>
        <p className="text-sm"><Link href={all ? "/admin/learning/reviews" : "/admin/learning/reviews?all=1"} className="font-semibold text-primary-600 hover:underline">{all ? "Show waiting only" : "Show all reviews"}</Link></p>
        <Table head={["Student", "Rating", "Review", "Status", ""]} empty={rows.length ? undefined : all ? "No reviews yet" : "No reviews waiting"} emptyIcon={ChatBubbleLeftEllipsisIcon}>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>
                <p className="font-medium">{r.student.name}</p>
                <p className="text-xs text-gray-500">{r.course.name} · {whenLabel(r.createdAt, now, tz)}</p>
              </td>
              <td><span className="flex">{[1, 2, 3, 4, 5].map((n) => <StarIcon key={n} className={`size-4 ${n <= r.rating ? "text-amber-400" : "text-gray-200"}`} />)}</span></td>
              <td className="max-w-md whitespace-normal text-gray-700">{r.body ?? <span className="text-gray-400">No text</span>}{r.reply && <p className="mt-1 text-xs text-gray-500">Reply: {r.reply}</p>}</td>
              <td><Badge tone={TONE[r.status]}>{r.status.toLowerCase()}</Badge></td>
              <td className="text-right">
                {can(me, "learning.edit") && (
                  <ActionModal label="Moderate" title="Review" submitLabel="Save" action={moderateReview.bind(null, r.id)}>
                    <Field label="Show on the course page?">
                      <Select name="status" defaultValue={r.status === "PENDING" ? "APPROVED" : r.status}>
                        <option value="APPROVED">Approve: show it</option>
                        <option value="HIDDEN">Hide it</option>
                        <option value="PENDING">Leave waiting</option>
                      </Select>
                    </Field>
                    <Field label="Reply (shown under the review)"><Textarea name="reply" rows={3} defaultValue={r.reply ?? ""} /></Field>
                  </ActionModal>
                )}
              </td>
            </tr>
          ))}
        </Table>
      </ClusterLayout>
    </>
  );
}
