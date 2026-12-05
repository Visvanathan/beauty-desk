import type { Metadata } from "next";
import Link from "next/link";
import { PencilSquareIcon, PlusIcon, RectangleStackIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatINR, toNumber } from "@/lib/money";
import { can, requireStaff } from "@/modules/team/access";
import { saveBundle, toggleBundle } from "@/modules/learning/admin-actions";
import { onlinePrice } from "@/modules/learning/checkout";
import { bundleSaving } from "@/modules/learning/rules";
import { Badge, Checkbox, Field, Input, PageHeader, Table, Textarea } from "@/components/ui";
import { ActionModal } from "@/components/admin/action-modal";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { learningNav } from "../nav";
import { ActionButton } from "../forms";

export const metadata: Metadata = { title: "Bundles" };

type Course = { id: number; name: string; fee: unknown; registrationFee: unknown };
type BundleRow = Awaited<ReturnType<typeof db.bundle.findMany>>[number];

/** Bundles (docs/modules/02-online-learning.md § 3): several online courses at one price, with their own checkout page. */
export default async function BundlesPage() {
  const me = await requireStaff("learning.view");
  const edit = can(me, "learning.edit");
  const [bundles, courses, sold] = await Promise.all([
    db.bundle.findMany({ orderBy: [{ isActive: "desc" }, { sortOrder: "asc" }, { id: "desc" }] }),
    db.course.findMany({ where: { mode: { in: ["ONLINE", "HYBRID"] }, status: { not: "ARCHIVED" } }, orderBy: { name: "asc" }, select: { id: true, name: true, fee: true, registrationFee: true } }),
    db.onlineOrder.groupBy({ by: ["bundleId"], where: { status: "PAID", bundleId: { not: null } }, _count: true }),
  ]);
  const byId = new Map(courses.map((c) => [c.id, c]));
  const soldBy = new Map(sold.map((s) => [s.bundleId, s._count]));

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Online learning", href: "/admin/learning" }, { label: "Bundles" }]}
        title="Bundles"
        description="Sell several online courses together at one price. Each course gets its own enrolment, progress and certificate."
        actions={edit && <ActionModal label="New bundle" icon={<PlusIcon className="size-5" />} title="New bundle" submitLabel="Create" slideOver action={saveBundle.bind(null, null)}><BundleFields courses={courses} /></ActionModal>}
      />
      <ClusterLayout items={await learningNav()}>
        <Table head={["Bundle", "Courses", "Price", "Sold", "", ""]} empty={bundles.length ? undefined : "No bundles yet"} emptyIcon={RectangleStackIcon}>
          {bundles.map((b) => {
            const separately = b.courseIds.reduce((a, id) => a + (byId.has(id) ? onlinePrice(byId.get(id)!) : 0), 0);
            const saving = bundleSaving(separately, toNumber(b.price));
            return (
              <tr key={b.id} className={b.isActive ? "" : "opacity-60"}>
                <td>
                  <p className="font-medium">{b.name}</p>
                  {b.isActive && <Link href={`/checkout/bundle/${b.slug}`} target="_blank" className="text-xs text-primary-600 hover:underline">/checkout/bundle/{b.slug}</Link>}
                </td>
                <td className="max-w-72 text-gray-600">{b.courseIds.map((id) => byId.get(id)?.name ?? `#${id}`).join(", ")}</td>
                <td>
                  <p className="font-semibold">{formatINR(b.price)}</p>
                  {saving && <p className="text-xs text-gray-500">{formatINR(separately)} separately · {saving.percent}% off</p>}
                </td>
                <td>{soldBy.get(b.id) ?? 0}</td>
                <td>{b.isActive ? <Badge tone="green">on sale</Badge> : <Badge>off</Badge>}</td>
                <td className="text-right">
                  {edit && (
                    <div className="flex items-center justify-end gap-1">
                      <ActionModal label="Edit" iconOnly icon={<PencilSquareIcon className="size-5" />} title={`Edit ${b.name}`} submitLabel="Save" slideOver action={saveBundle.bind(null, b.id)}><BundleFields courses={courses} b={b} /></ActionModal>
                      <ActionButton action={toggleBundle.bind(null, b.id)} variant="link">{b.isActive ? "Take off sale" : "Put on sale"}</ActionButton>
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

function BundleFields({ courses, b }: { courses: Course[]; b?: BundleRow }) {
  return (
    <div className="space-y-4">
      <Field label="Name"><Input name="name" defaultValue={b?.name} required placeholder="e.g. Complete makeup artist pack" /></Field>
      <Field label="Web address" help="Blank = made from the name"><Input name="slug" defaultValue={b?.slug} /></Field>
      <Field label="Short description"><Textarea name="description" rows={3} defaultValue={b?.description ?? ""} /></Field>
      <Field label="Image link (optional)" help="Blank = the first course's image"><Input name="image" defaultValue={b?.image ?? ""} placeholder="https://… or /uploads/…" /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Bundle price (₹)"><Input name="price" type="number" min={1} step="0.01" defaultValue={b ? toNumber(b.price) : ""} required /></Field>
        <Field label="MRP (₹)" help="Blank = the courses' prices added up"><Input name="mrp" type="number" min={0} step="0.01" defaultValue={b?.mrp ? toNumber(b.mrp) : ""} /></Field>
        <Field label="GST %"><Input name="gstRate" type="number" min={0} max={28} step="0.01" defaultValue={b ? toNumber(b.gstRate) : 18} /></Field>
        <Field label="Order on the courses page"><Input name="sortOrder" type="number" min={0} defaultValue={b?.sortOrder ?? 0} /></Field>
      </div>
      <Checkbox name="gstInclusive" label="The price includes GST" defaultChecked={b?.gstInclusive ?? true} />
      <Checkbox name="isActive" label="On sale" defaultChecked={b?.isActive ?? true} />
      <fieldset>
        <legend className="text-sm font-medium">Courses <span className="font-normal text-gray-500">(at least two)</span></legend>
        <div className="mt-2 max-h-56 space-y-1 overflow-y-auto">
          {courses.map((c) => (
            <label key={c.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="courseIds" value={c.id} defaultChecked={b?.courseIds.includes(c.id)} className="accent-primary-600" />
              {c.name} <span className="text-gray-400">{formatINR(onlinePrice(c))}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
