import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { toNumber } from "@/lib/money";
import { requireStaff } from "@/modules/team/access";
import { getSettings } from "@/modules/settings/service";
import { formatPhone } from "@/modules/crm/rules";
import { clientExtras } from "@/modules/parlour/actions";
import { servicePrice, type PlanKind } from "@/modules/parlour/rules";
import { Card, PageHeader } from "@/components/ui";
import { BillForm } from "./bill-form";

export const metadata: Metadata = { title: "New bill" };

/** A bill for a booked appointment (?appointment=ID, its service already added) or a walk-in. */
export default async function NewParlourBillPage({ searchParams }: PageProps<"/admin/parlour/bills/new">) {
  const me = await requireStaff("parlour.edit");
  const appointmentId = Number((await searchParams).appointment) || null;
  const appointment = appointmentId ? await db.parlourAppointment.findUnique({ where: { id: appointmentId }, include: { client: true, service: true, bill: { select: { id: true } } } }) : null;
  if (appointmentId && (!appointment || appointment.status !== "BOOKED" || appointment.bill)) notFound();
  const [services, plans, settings, extras] = await Promise.all([
    db.parlourService.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    db.parlourPlan.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    getSettings(),
    appointment ? clientExtras(appointment.clientId) : null,
  ]);

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Appointments", href: "/admin/parlour" }, { label: "Bills", href: "/admin/parlour/bills" }, { label: "New" }]} title={appointment ? `Bill for ${appointment.client.name}` : "Walk-in bill"} />
      <Card className="max-w-2xl">
        <BillForm
          services={services.map((s) => ({ id: s.id, name: s.name, price: servicePrice(s).price }))}
          plans={plans.map((p) => ({ id: p.id, kind: p.kind as PlanKind, name: p.name, price: toNumber(p.price), discountPercent: p.discountPercent }))}
          appointment={appointment && extras && {
            id: appointment.id,
            client: `${appointment.client.name} · ${formatPhone(appointment.client.phone)}`,
            line: { kind: "SERVICE", ref: appointment.service.id, name: appointment.service.name, price: servicePrice(appointment.service).price, qty: 1 },
            extras,
          }}
          maxDiscountPercent={me.role.isOwner ? 100 : me.role.maxDiscountPercent}
          gst={{ rate: settings.parlour_gst_rate, inclusive: settings.parlour_gst_inclusive }}
        />
      </Card>
    </>
  );
}
