import type { Metadata } from "next";
import { PencilSquareIcon, PlusIcon, TicketIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { isoDate } from "@/lib/dates";
import { formatINR, toNumber } from "@/lib/money";
import { can, requireStaff } from "@/modules/team/access";
import { saveCoupon, toggleCoupon } from "@/modules/learning/admin-actions";
import { Badge, Checkbox, Field, Input, PageHeader, Select, Table } from "@/components/ui";
import { ActionModal } from "@/components/admin/action-modal";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { learningNav } from "../nav";
import { ActionButton } from "../forms";

export const metadata: Metadata = { title: "Coupons" };

type CouponRow = Awaited<ReturnType<typeof db.coupon.findMany>>[number];

/** Coupons for online checkout (docs/modules/02-online-learning.md § 3): percent or amount, courses, first purchase, dates, limits. */
export default async function CouponsPage() {
  const me = await requireStaff("learning.view");
  const edit = can(me, "learning.edit");
  const [coupons, courses] = await Promise.all([
    db.coupon.findMany({ orderBy: [{ isActive: "desc" }, { createdAt: "desc" }] }),
    db.course.findMany({ where: { mode: { in: ["ONLINE", "HYBRID"] }, status: { not: "ARCHIVED" } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const names = new Map(courses.map((c) => [c.id, c.name]));
  const now = new Date();

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Online learning", href: "/admin/learning" }, { label: "Coupons" }]}
        title="Coupons"
        description="Buyers type the code at checkout. A coupon is counted once the payment goes through."
        actions={edit && <ActionModal label="New coupon" icon={<PlusIcon className="size-5" />} title="New coupon" submitLabel="Create" slideOver action={saveCoupon.bind(null, null)}><CouponFields courses={courses} /></ActionModal>}
      />
      <ClusterLayout items={await learningNav()}>
        <Table head={["Code", "Discount", "Courses", "Valid", "Used", "", ""]} empty={coupons.length ? undefined : "No coupons yet"} emptyIcon={TicketIcon}>
          {coupons.map((c) => {
            const expired = c.endsAt && c.endsAt < now;
            return (
              <tr key={c.id} className={c.isActive && !expired ? "" : "opacity-60"}>
                <td className="font-mono font-semibold">{c.code}{c.firstPurchaseOnly && <p className="font-sans text-xs font-normal text-gray-500">First purchase only</p>}</td>
                <td>{c.kind === "PERCENT" ? `${toNumber(c.value)}%${c.maxDiscount ? ` up to ${formatINR(c.maxDiscount)}` : ""}` : formatINR(c.value)}{toNumber(c.minAmount) > 0 && <p className="text-xs text-gray-500">min {formatINR(c.minAmount)}</p>}</td>
                <td className="max-w-56 truncate text-gray-600">{c.courseIds.length ? c.courseIds.map((id) => names.get(id) ?? `#${id}`).join(", ") : "All online courses"}</td>
                <td className="text-gray-600">{c.startsAt ? isoDate(c.startsAt) : "—"} → {c.endsAt ? isoDate(c.endsAt) : "no end"}</td>
                <td>{c.usedCount}{c.usageLimit ? ` / ${c.usageLimit}` : ""}</td>
                <td>{!c.isActive ? <Badge>off</Badge> : expired ? <Badge tone="amber">expired</Badge> : <Badge tone="green">on</Badge>}</td>
                <td className="text-right">
                  {edit && (
                    <div className="flex items-center justify-end gap-1">
                      <ActionModal label="Edit" iconOnly icon={<PencilSquareIcon className="size-5" />} title={`Edit ${c.code}`} submitLabel="Save" slideOver action={saveCoupon.bind(null, c.id)}><CouponFields courses={courses} c={c} /></ActionModal>
                      <ActionButton action={toggleCoupon.bind(null, c.id)} variant="link">{c.isActive ? "Switch off" : "Switch on"}</ActionButton>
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

function CouponFields({ courses, c }: { courses: { id: number; name: string }[]; c?: CouponRow }) {
  return (
    <div className="space-y-4">
      <Field label="Code"><Input name="code" defaultValue={c?.code} required className="uppercase" placeholder="e.g. DIWALI20" /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Kind">
          <Select name="kind" defaultValue={c?.kind ?? "PERCENT"}><option value="PERCENT">Percent off</option><option value="AMOUNT">Rupees off</option></Select>
        </Field>
        <Field label="Value"><Input name="value" type="number" step="0.01" min={0} defaultValue={c ? toNumber(c.value) : ""} required /></Field>
        <Field label="Most it can take off (₹)" help="Percent coupons; blank = no cap"><Input name="maxDiscount" type="number" min={0} defaultValue={c?.maxDiscount ? toNumber(c.maxDiscount) : ""} /></Field>
        <Field label="Minimum price (₹)"><Input name="minAmount" type="number" min={0} defaultValue={c ? toNumber(c.minAmount) : ""} /></Field>
        <Field label="Starts"><Input name="startsAt" type="date" defaultValue={c?.startsAt ? isoDate(c.startsAt) : ""} /></Field>
        <Field label="Ends"><Input name="endsAt" type="date" defaultValue={c?.endsAt ? isoDate(c.endsAt) : ""} /></Field>
        <Field label="Total uses" help="Blank = no limit"><Input name="usageLimit" type="number" min={1} defaultValue={c?.usageLimit ?? ""} /></Field>
        <Field label="Uses per phone"><Input name="perPhoneLimit" type="number" min={0} defaultValue={c?.perPhoneLimit ?? 1} /></Field>
      </div>
      <Checkbox name="firstPurchaseOnly" label="First purchase only" defaultChecked={c?.firstPurchaseOnly} />
      <fieldset>
        <legend className="text-sm font-medium">Courses <span className="font-normal text-gray-500">(none ticked = every online course)</span></legend>
        <div className="mt-2 max-h-48 space-y-1 overflow-y-auto">
          {courses.map((x) => (
            <label key={x.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="courseIds" value={x.id} defaultChecked={c?.courseIds.includes(x.id)} className="accent-primary-600" />{x.name}</label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
