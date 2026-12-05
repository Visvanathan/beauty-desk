import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { addDays, formatDay, formatTime, isIsoDate, todayIso, zonedTime, zonedToUtc } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { can, requireStaff } from "@/modules/team/access";
import { formatPhone } from "@/modules/crm/rules";
import { bookAppointment, setAppointmentStatus } from "@/modules/parlour/actions";
import { parlourStylists } from "@/modules/parlour/service";
import { APPOINTMENT_STATUS, billNumber, servicePriceText } from "@/modules/parlour/rules";
import { Badge, ButtonLink, Field, Input, PageHeader, Select, Table, Textarea } from "@/components/ui";
import { ActionModal } from "@/components/admin/action-modal";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { ActionButton } from "../learning/forms";
import { parlourNav } from "./nav";

export const metadata: Metadata = { title: "Appointments" };

/** One day's parlour appointments: book, cancel, mark no-show, or bill. */
export default async function ParlourAppointmentsPage({ searchParams }: PageProps<"/admin/parlour">) {
  const me = await requireStaff("parlour.view");
  const edit = can(me, "parlour.edit");
  const { timezone } = await getSettings();
  const raw = (await searchParams).date;
  const day = typeof raw === "string" && isIsoDate(raw) ? raw : todayIso(timezone);
  const from = zonedToUtc(day, "00:00", timezone);
  const to = zonedToUtc(addDays(day, 1), "00:00", timezone);

  const [appointments, services, stylists] = await Promise.all([
    db.parlourAppointment.findMany({
      where: { startsAt: { gte: from, lt: to }, ...(me.role.ownRecordsOnly && { stylistId: me.id }) },
      include: { client: true, service: true, stylist: { select: { name: true } }, bill: { select: { id: true, total: true } } },
      orderBy: { startsAt: "asc" },
    }),
    db.parlourService.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    parlourStylists(),
  ]);
  const booked = appointments.filter((a) => a.status === "BOOKED").length;

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Appointments" }]}
        title="Appointments"
        description={`${formatDay(day, { weekday: true, year: true })} · ${booked} waiting`}
        actions={
          edit && (
            <div className="flex gap-2">
              <ButtonLink href="/admin/parlour/bills/new" variant="secondary">Walk-in bill</ButtonLink>
              {services.length > 0 ? (
                <ActionModal label="Book" icon={<PlusIcon className="size-5" />} variant="primary" title="Book an appointment" submitLabel="Book" action={bookAppointment}>
                  <div className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Client phone"><Input name="phone" type="tel" required placeholder="98765 43210" /></Field>
                      <Field label="Name" help="Only needed for a new client"><Input name="name" /></Field>
                    </div>
                    <Field label="Service">
                      <Select name="serviceId" required defaultValue="">
                        <option value="" disabled>Pick a service</option>
                        {services.map((s) => <option key={s.id} value={s.id}>{s.name} · {servicePriceText(s)} · {s.durationMin} min</option>)}
                      </Select>
                    </Field>
                    <Field label="Staff">
                      <Select name="stylistId" defaultValue="">
                        <option value="">Any</option>
                        {stylists.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </Select>
                    </Field>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Date"><Input name="date" type="date" defaultValue={day} required /></Field>
                      <Field label="Time"><Input name="time" type="time" step={300} required /></Field>
                    </div>
                    <Field label="Notes"><Textarea name="notes" rows={2} maxLength={500} /></Field>
                  </div>
                </ActionModal>
              ) : (
                <ButtonLink href="/admin/parlour/services" variant="primary">Add services first</ButtonLink>
              )}
            </div>
          )
        }
      />
      <ClusterLayout items={parlourNav(me)}>
        <div className="flex items-center gap-2">
          <ButtonLink href={`/admin/parlour?date=${addDays(day, -1)}`} variant="secondary" aria-label="Previous day"><ChevronLeftIcon className="size-5" /></ButtonLink>
          <form className="flex gap-2">
            <Input name="date" type="date" defaultValue={day} className="w-auto" />
            <button type="submit" className="text-sm font-medium text-primary-600">Go</button>
          </form>
          <ButtonLink href={`/admin/parlour?date=${addDays(day, 1)}`} variant="secondary" aria-label="Next day"><ChevronRightIcon className="size-5" /></ButtonLink>
          {day !== todayIso(timezone) && <Link href="/admin/parlour" className="text-sm font-medium text-primary-600">Today</Link>}
        </div>
        <Table head={["Time", "Client", "Service", "Staff", "Status", ""]} empty={appointments.length ? undefined : "No appointments this day"} emptyIcon={CalendarDaysIcon}>
          {appointments.map((a) => {
            const st = APPOINTMENT_STATUS[a.status];
            return (
              <tr key={a.id} className={a.status === "CANCELLED" || a.status === "NO_SHOW" ? "opacity-60" : ""}>
                <td className="whitespace-nowrap font-medium text-gray-950">{formatTime(zonedTime(a.startsAt, timezone))} – {formatTime(zonedTime(a.endsAt, timezone))}</td>
                <td>{me.role.ownRecordsOnly ? <span className="font-medium text-gray-950">{a.client.name}</span> : <Link href={`/admin/parlour/clients/${a.client.id}`} className="font-medium text-primary-600">{a.client.name}</Link>}<p className="text-xs text-gray-500">{formatPhone(a.client.phone)}</p>{a.notes && <p className="max-w-56 truncate text-xs text-gray-500">{a.notes}</p>}</td>
                <td>{a.service.name}</td>
                <td className="text-gray-600">{a.stylist?.name ?? "Any"}</td>
                <td><Badge tone={st.tone}>{st.label}</Badge></td>
                <td className="text-right">
                  {a.bill && me.role.ownRecordsOnly ? (
                    <span className="text-sm text-gray-500">Billed</span>
                  ) : a.bill ? (
                    <Link href={`/admin/print/parlour-bill/${a.bill.id}`} target="_blank" className="text-sm font-medium text-primary-600">{billNumber(a.bill.id)} · {formatINR(a.bill.total)}</Link>
                  ) : (
                    edit && a.status === "BOOKED" && (
                      <div className="flex items-center justify-end gap-1">
                        <ButtonLink href={`/admin/parlour/bills/new?appointment=${a.id}`} variant="primary">Bill</ButtonLink>
                        <ActionButton action={setAppointmentStatus.bind(null, a.id, "NO_SHOW")} variant="link">No-show</ActionButton>
                        <ActionButton action={setAppointmentStatus.bind(null, a.id, "CANCELLED")} variant="link">Cancel</ActionButton>
                      </div>
                    )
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
