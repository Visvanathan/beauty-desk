import type { Metadata } from "next";
import Link from "next/link";
import { ChatBubbleLeftRightIcon, ClockIcon, EnvelopeIcon, MapPinIcon, PhoneIcon } from "@heroicons/react/24/outline";
import { getSettings } from "@/modules/settings/service";
import { btn, ExternalLink, PublicSite } from "@/components/public-site";

export const metadata: Metadata = { title: "Contact us" };

export default async function ContactPage() {
  const s = await getSettings();
  const phone = s.mobile.replace(/[^\d+]/g, "");
  // Settings → Contact "Map embed URL" if set (a pasted <iframe> works too); otherwise Google Maps for the address, which needs no API key.
  const place = encodeURIComponent(s.address.replace(/\s+/g, " ").trim());
  const mapSrc = s.map_embed.match(/src="([^"]+)"/)?.[1] ?? (s.map_embed || `https://www.google.com/maps?q=${place}&output=embed`);
  const directions = s.map_url || `https://www.google.com/maps/search/?api=1&query=${place}`;
  const rows = [
    { icon: MapPinIcon, label: "Studio address", value: s.address, extra: <ExternalLink href={directions}>Get directions</ExternalLink> },
    { icon: PhoneIcon, label: "Call us", value: s.mobile ? <a href={`tel:${phone}`} className="hover:text-primary">{s.mobile}</a> : "Call the academy" },
    { icon: ChatBubbleLeftRightIcon, label: "WhatsApp", value: s.whatsapp ? <a href={`https://wa.me/${s.whatsapp}`} target="_blank" rel="noreferrer" className="hover:text-primary">Message us on WhatsApp</a> : "Ask the desk" },
    { icon: EnvelopeIcon, label: "Email", value: <a href={`mailto:${s.email}`} className="hover:text-primary">{s.email}</a> },
    { icon: ClockIcon, label: "Opening hours", value: s.hours },
  ];
  return (
    <PublicSite settings={s} eyebrow="Contact" title="We'd love to hear from you." intro="Questions about courses, fees, batch timings or a studio visit? Reach us whichever way suits you. We usually reply within one working day.">
      <div className="grid gap-8 lg:grid-cols-[1fr_1.1fr]">
        <div className="rounded-[2rem] border border-line bg-card p-8 sm:p-10">
          <ul className="space-y-7">
            {rows.map((r) => (
              <li key={r.label} className="flex gap-5">
                <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent text-primary"><r.icon className="size-6" /></span>
                <div>
                  <p className="text-xs font-bold uppercase tracking-[.16em] text-muted">{r.label}</p>
                  <div className="mt-1 text-[15px] leading-7 text-secondary">{r.value}</div>
                  {r.extra && <div className="mt-2 text-sm">{r.extra}</div>}
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-8">
          <div className="rounded-[2rem] bg-secondary p-8 text-on-dark sm:p-10">
            <h2 className="font-serif text-3xl font-semibold text-white">Ready to talk about a course?</h2>
            <p className="mt-3 text-[15px] leading-7 text-on-dark-muted">Share a few details and a counsellor will call you with fees, batch dates and a time for your free demo class.</p>
            <Link href="/enquiry" className={`${btn} mt-7`}>Send an enquiry</Link>
          </div>
          <div className="rounded-[2rem] border border-line bg-card p-8 sm:p-10">
            <h2 className="font-serif text-2xl font-semibold text-secondary">Visiting the studio?</h2>
            <p className="mt-3 text-[15px] leading-7 text-muted">Walk-ins are welcome during opening hours. To meet a trainer or watch a live class, call ahead and we&apos;ll set a time.</p>
          </div>
        </div>
      </div>
      <div className="mt-8 overflow-hidden rounded-[2rem] border border-line bg-card">
        <iframe title={`Map to ${s.academy_name}`} src={mapSrc} loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen className="block h-[26rem] w-full border-0" />
      </div>
    </PublicSite>
  );
}
