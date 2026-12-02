import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicCta, PublicSite, TextCard } from "@/components/public-site";
import { getSettings } from "@/modules/settings/service";

export const metadata: Metadata = { title: "Beauty services" };
export default async function ServicesPage() {
  const s = await getSettings();
  if (!s.feature_parlour) notFound();
  return <PublicSite settings={s} eyebrow="BEAUTY SERVICES" title="A little care, with a trained hand." intro="Ask our team about beauty and occasion services available through the academy. We’ll help confirm availability, timings and a quote before you book."><div className="grid gap-5 md:grid-cols-2"><TextCard title="Makeup & occasions">Makeup services for special occasions, events and bridal parties. Tell us your date, venue and party size and we’ll get back to you with options.</TextCard><TextCard title="Hair, skin & nails">Ask about current services and availability. Our team can help match your needs with the right service and appointment.</TextCard></div><p className="mt-6 max-w-2xl text-sm leading-7 text-muted">Service menu and prices vary by location and availability. Please confirm details with the team before your visit.</p><div className="mt-8"><PublicCta /></div></PublicSite>;
}
