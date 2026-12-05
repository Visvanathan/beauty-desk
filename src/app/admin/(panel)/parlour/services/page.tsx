import type { Metadata } from "next";
import { PencilSquareIcon, PlusIcon, SparklesIcon } from "@heroicons/react/24/outline";
import { forbidden } from "next/navigation";
import { db } from "@/lib/db";
import { formatINR, toNumber } from "@/lib/money";
import { can, requireStaff } from "@/modules/team/access";
import { saveService, toggleService } from "@/modules/parlour/actions";
import { servicePrice } from "@/modules/parlour/rules";
import { Badge, Field, Input, PageHeader, Table } from "@/components/ui";
import { ImageInput } from "@/components/image-input";
import { ActionModal } from "@/components/admin/action-modal";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { ActionButton } from "../../learning/forms";
import { parlourNav } from "../nav";

export const metadata: Metadata = { title: "Services" };

type ServiceRow = Awaited<ReturnType<typeof db.parlourService.findMany>>[number];

/** The parlour's service menu: name, price and how long it takes. */
export default async function ParlourServicesPage() {
  const me = await requireStaff("parlour.view");
  if (me.role.ownRecordsOnly) forbidden();
  const edit = can(me, "parlour.edit");
  const services = await db.parlourService.findMany({ orderBy: [{ isActive: "desc" }, { name: "asc" }] });

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Appointments", href: "/admin/parlour" }, { label: "Services" }]}
        title="Services"
        actions={edit && <ActionModal label="New service" icon={<PlusIcon className="size-5" />} title="New service" submitLabel="Add" action={saveService.bind(null, null)}><ServiceFields /></ActionModal>}
      />
      <ClusterLayout items={parlourNav(me)}>
        <Table head={["Service", "Price", "Time", "", ""]} empty={services.length ? undefined : "No services yet"} emptyIcon={SparklesIcon}>
          {services.map((s) => (
            <tr key={s.id} className={s.isActive ? "" : "opacity-60"}>
              <td className="font-medium text-gray-950">{s.name}</td>
              <td><ServicePrice s={s} /></td>
              <td className="text-gray-600">{s.durationMin} min</td>
              <td>{s.isActive ? <Badge tone="green">on</Badge> : <Badge>off</Badge>}</td>
              <td className="text-right">
                {edit && (
                  <div className="flex items-center justify-end gap-1">
                    <ActionModal label="Edit" iconOnly icon={<PencilSquareIcon className="size-5" />} title={`Edit ${s.name}`} submitLabel="Save" action={saveService.bind(null, s.id)}><ServiceFields s={s} /></ActionModal>
                    <ActionButton action={toggleService.bind(null, s.id)} variant="link">{s.isActive ? "Switch off" : "Switch on"}</ActionButton>
                  </div>
                )}
              </td>
            </tr>
          ))}
        </Table>
      </ClusterLayout>
    </>
  );
}

function ServicePrice({ s }: { s: ServiceRow }) {
  const p = servicePrice(s);
  if (!p.onOffer) return <>{formatINR(p.price)}</>;
  return (
    <span className="whitespace-nowrap">
      <span className="font-medium text-gray-950">{formatINR(p.price)}</span>{" "}
      <s className="text-gray-500">{formatINR(p.regular)}</s>
    </span>
  );
}

function ServiceFields({ s }: { s?: ServiceRow }) {
  return (
    <div className="space-y-4">
      <Field label="Name"><Input name="name" defaultValue={s?.name} required placeholder="e.g. Hair cut" /></Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Regular price (₹)"><Input name="price" type="number" step="0.01" min={0} defaultValue={s ? toNumber(s.price) : ""} required /></Field>
        <Field label="Offer price (₹)" help="Leave blank for no offer"><Input name="offerPrice" type="number" step="0.01" min={0} defaultValue={s?.offerPrice != null ? toNumber(s.offerPrice) : ""} /></Field>
        <Field label="Time (minutes)"><Input name="durationMin" type="number" min={5} step={5} defaultValue={s?.durationMin ?? 30} required /></Field>
      </div>
      <Field label="Photo" help="Shown with this service on the website’s Services page."><ImageInput name="image" current={s?.image} /></Field>
    </div>
  );
}
