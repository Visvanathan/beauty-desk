import type { Metadata } from "next";
import Link from "next/link";
import { PencilSquareIcon, PlusIcon, TicketIcon } from "@heroicons/react/24/outline";
import { forbidden } from "next/navigation";
import { db } from "@/lib/db";
import { formatDay, zonedIsoDate } from "@/lib/dates";
import { formatINR, toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { can, requireStaff } from "@/modules/team/access";
import { savePlan, togglePlan } from "@/modules/parlour/actions";
import { billNumber, PLAN_KINDS, type PlanKind } from "@/modules/parlour/rules";
import { Badge, Card, Field, Input, PageHeader, Select, Table } from "@/components/ui";
import { ImageInput } from "@/components/image-input";
import { ActionModal } from "@/components/admin/action-modal";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { ActionButton } from "../../learning/forms";
import { parlourNav } from "../nav";

export const metadata: Metadata = { title: "Packages" };

type PlanRow = Awaited<ReturnType<typeof db.parlourPlan.findMany>>[number];
type ServiceOption = { id: number; name: string };

/** Packages (sessions of one service) and memberships (% off) sold on a bill, and the gift vouchers sold. */
export default async function ParlourPackagesPage() {
  const me = await requireStaff("parlour.view");
  if (me.role.ownRecordsOnly) forbidden();
  const edit = can(me, "parlour.edit");
  const { timezone } = await getSettings();
  const now = new Date();
  const [plans, services, sold, vouchers] = await Promise.all([
    db.parlourPlan.findMany({ orderBy: [{ isActive: "desc" }, { kind: "desc" }, { name: "asc" }], include: { service: { select: { name: true } } } }),
    db.parlourService.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.clientPlan.groupBy({ by: ["planId"], where: { endsAt: { gt: now } }, _count: true }),
    db.parlourVoucher.findMany({ orderBy: { createdAt: "desc" }, take: 50, include: { client: { select: { id: true, name: true } } } }),
  ]);
  const active = new Map(sold.map((s) => [s.planId, s._count]));
  const day = (d: Date) => formatDay(zonedIsoDate(d, timezone), { year: true });
  const newButton = (kind: PlanKind) => (
    <ActionModal label={`New ${PLAN_KINDS[kind].toLowerCase()}`} icon={<PlusIcon className="size-5" />} title={`New ${PLAN_KINDS[kind].toLowerCase()}`} submitLabel="Add" action={savePlan.bind(null, null, kind)}>
      <PlanFields kind={kind} services={services} />
    </ActionModal>
  );

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Appointments", href: "/admin/parlour" }, { label: "Packages" }]}
        title="Packages, memberships and vouchers"
        description="Sell them on a bill. A package is a number of sessions of one service; a membership gives a % off every service until it ends."
        actions={edit && <div className="flex gap-2">{newButton("PACKAGE")}{newButton("MEMBERSHIP")}</div>}
      />
      <ClusterLayout items={parlourNav(me)}>
        <Table head={["Name", "What the client gets", "Price", "Valid for", "Active now", "", ""]} empty={plans.length ? undefined : "No packages or memberships yet"}>
          {plans.map((p) => (
            <tr key={p.id} className={p.isActive ? "" : "opacity-60"}>
              <td><p className="font-medium text-gray-950">{p.name}</p><p className="text-xs text-gray-500">{PLAN_KINDS[p.kind as PlanKind]}</p></td>
              <td className="text-gray-600">{p.kind === "PACKAGE" ? `${p.sessions} × ${p.service?.name ?? "service"}` : `${p.discountPercent}% off services`}</td>
              <td>{formatINR(p.price)}</td>
              <td className="text-gray-600">{p.validDays} days</td>
              <td>{active.get(p.id) ?? 0}</td>
              <td>{p.isActive ? <Badge tone="green">on sale</Badge> : <Badge>off</Badge>}</td>
              <td className="text-right">
                {edit && (
                  <div className="flex items-center justify-end gap-1">
                    <ActionModal label="Edit" iconOnly icon={<PencilSquareIcon className="size-5" />} title={`Edit ${p.name}`} submitLabel="Save" description="Changes apply to new sales only." action={savePlan.bind(null, p.id, p.kind as PlanKind)}>
                      <PlanFields kind={p.kind as PlanKind} services={services} p={p} />
                    </ActionModal>
                    <ActionButton action={togglePlan.bind(null, p.id)} variant="link">{p.isActive ? "Stop selling" : "Sell again"}</ActionButton>
                  </div>
                )}
              </td>
            </tr>
          ))}
        </Table>

        <Card title="Gift vouchers sold" description="Sold on a bill (add “Gift voucher” and type the amount). The code is printed on that bill." bodyClassName="p-0">
          <Table head={["Code", "Bought by", "Amount", "Left", "Valid till", "Bill"]} empty={vouchers.length ? undefined : "No vouchers sold yet"} emptyIcon={TicketIcon}>
            {vouchers.map((v) => (
              <tr key={v.id}>
                <td className="font-mono font-medium text-gray-950">{v.code}</td>
                <td><Link href={`/admin/parlour/clients/${v.client.id}`} className="text-primary-600">{v.client.name}</Link></td>
                <td>{formatINR(v.amount)}</td>
                <td>{toNumber(v.balance) > 0 ? formatINR(v.balance) : <Badge>used</Badge>}</td>
                <td className={v.expiresAt <= now ? "text-red-600" : "text-gray-600"}>{day(v.expiresAt)}</td>
                <td><Link href={`/admin/print/parlour-bill/${v.billId}`} target="_blank" className="text-primary-600">{billNumber(v.billId)}</Link></td>
              </tr>
            ))}
          </Table>
        </Card>
      </ClusterLayout>
    </>
  );
}

function PlanFields({ kind, services, p }: { kind: PlanKind; services: ServiceOption[]; p?: PlanRow }) {
  return (
    <div className="space-y-4">
      <Field label="Name"><Input name="name" defaultValue={p?.name} required placeholder={kind === "PACKAGE" ? "e.g. 6 facials" : "e.g. Gold membership"} /></Field>
      {kind === "PACKAGE" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Service">
            <Select name="serviceId" defaultValue={p?.serviceId ?? ""} required>
              <option value="">Pick a service</option>
              {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
          <Field label="Sessions"><Input name="sessions" type="number" min={2} max={100} defaultValue={p?.sessions ?? 6} required /></Field>
        </div>
      ) : (
        <Field label="Discount on every service (%)"><Input name="discountPercent" type="number" min={1} max={90} defaultValue={p?.discountPercent ?? 15} required /></Field>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Price (₹)"><Input name="price" type="number" step="0.01" min={1} defaultValue={p ? toNumber(p.price) : ""} required /></Field>
        <Field label="Valid for (days)" help="From the day it is sold"><Input name="validDays" type="number" min={1} max={3650} defaultValue={p?.validDays ?? (kind === "PACKAGE" ? 180 : 365)} required /></Field>
      </div>
      <Field label="Photo" help="Shown with it on the website’s Services page."><ImageInput name="image" current={p?.image} /></Field>
    </div>
  );
}
