import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { isoDate, isTime, todayIso } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { requireStaff } from "@/modules/team/access";
import { formatPhone } from "@/modules/crm/rules";
import { bookAppointment } from "@/modules/parlour/actions";
import { parlourStylists } from "@/modules/parlour/service";
import { servicePriceText } from "@/modules/parlour/rules";
import { Card, Field, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { InlineForm } from "../../learning/forms";

export const metadata: Metadata = { title: "Book appointment" };

/** Turn an enquiry into an appointment: name, phone, service and the preferred time come from the enquiry. */
export default async function BookFromEnquiryPage({ searchParams }: PageProps<"/admin/parlour/book">) {
  await requireStaff("parlour.edit");
  const leadId = Number((await searchParams).lead) || 0;
  const lead = await db.lead.findFirst({ where: { id: leadId, type: "PARLOUR" } });
  if (!lead) notFound();
  const [{ timezone }, services, stylists] = await Promise.all([getSettings(), db.parlourService.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }), parlourStylists()]);
  const service = services.find((s) => s.name.slice(0, 40) === lead.eventType);

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Enquiries", href: `/admin/enquiries/${lead.id}` }, { label: lead.name, href: `/admin/enquiries/${lead.id}` }, { label: "Book appointment" }]} title={`Book ${lead.name}`} description={lead.message ?? undefined} />
      <Card className="max-w-2xl">
        <InlineForm action={bookAppointment} submitLabel="Book">
          <input type="hidden" name="leadId" value={lead.id} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Client phone"><Input name="phone" type="tel" defaultValue={formatPhone(lead.phone)} required /></Field>
            <Field label="Name"><Input name="name" defaultValue={lead.name} /></Field>
          </div>
          <Field label="Service">
            <Select name="serviceId" required defaultValue={service?.id ?? ""}>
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
            <Field label="Date"><Input name="date" type="date" defaultValue={lead.eventDate ? isoDate(lead.eventDate) : todayIso(timezone)} required /></Field>
            <Field label="Time"><Input name="time" type="time" step={300} defaultValue={lead.preferredTiming && isTime(lead.preferredTiming) ? lead.preferredTiming : ""} required /></Field>
          </div>
          <Field label="Notes"><Textarea name="notes" rows={2} maxLength={500} /></Field>
        </InlineForm>
      </Card>
    </>
  );
}
