import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireStaff } from "@/modules/team/access";
import { formatPhone } from "@/modules/crm/rules";
import { servicePrice } from "@/modules/parlour/rules";
import { Card, PageHeader } from "@/components/ui";
import { BillForm } from "./bill-form";

export const metadata: Metadata = { title: "New bill" };

/** A bill for a booked appointment (?appointment=ID, its service already added) or a walk-in. */
export default async function NewParlourBillPage({ searchParams }: PageProps<"/admin/parlour/bills/new">) {
  const me = await requireStaff("parlour.edit");
  const appointmentId = Number((await searchParams).appointment) || null;
  const appointment = appointmentId ? await db.parlourAppointment.findUnique({ where: { id: appointmentId }, include: { client: true, service: true, bill: { select: { id: true } } } }) : null;
  if (appointmentId && (!appointment || appointment.status !== "BOOKED" || appointment.bill)) notFound();
  const services = await db.parlourService.findMany({ where: { isActive: true }, orderBy: { name: "asc" } });

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Appointments", href: "/admin/parlour" }, { label: "Bills", href: "/admin/parlour/bills" }, { label: "New" }]} title={appointment ? `Bill for ${appointment.client.name}` : "Walk-in bill"} />
      <Card className="max-w-2xl">
        <BillForm
          services={services.map((s) => ({ id: s.id, name: s.name, price: servicePrice(s).price }))}
          appointment={appointment && { id: appointment.id, client: `${appointment.client.name} · ${formatPhone(appointment.client.phone)}`, line: { name: appointment.service.name, price: servicePrice(appointment.service).price, qty: 1 } }}
          maxDiscountPercent={me.role.isOwner ? 100 : me.role.maxDiscountPercent}
        />
      </Card>
    </>
  );
}
