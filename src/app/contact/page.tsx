import type { Metadata } from "next";
import { MapPinIcon, ClockIcon, PhoneIcon, EnvelopeIcon } from "@heroicons/react/24/outline";
import { PublicSite, TextCard, ExternalLink } from "@/components/public-site";
import { getSettings } from "@/modules/settings/service";

export const metadata: Metadata = { title: "Contact" };
export default async function ContactPage() {
  const s = await getSettings();
  const phone = s.mobile.replace(/[^\d+]/g, "");
  return <PublicSite settings={s} eyebrow="WE’RE HERE TO HELP" title="Let’s talk about what’s next." intro="Ask about courses, batch dates, fees or visiting the academy. Our team will help you find the right person and next step."><div className="grid gap-5 md:grid-cols-2"><TextCard title="Visit us"><p className="flex gap-3"><MapPinIcon className="mt-1 h-5 w-5 shrink-0 text-primary" />{s.address}</p>{s.map_url && <p className="mt-4"><ExternalLink href={s.map_url}>Get directions</ExternalLink></p>}</TextCard><TextCard title="Call or write"><p className="flex gap-3"><PhoneIcon className="h-5 w-5 shrink-0 text-primary" />{s.mobile ? <a href={`tel:${phone}`} className="hover:text-primary">{s.mobile}</a> : "Call the academy"}</p><p className="mt-3 flex gap-3"><EnvelopeIcon className="h-5 w-5 shrink-0 text-primary" /><a href={`mailto:${s.email}`} className="hover:text-primary">{s.email}</a></p></TextCard><TextCard title="Opening hours"><p className="flex gap-3"><ClockIcon className="h-5 w-5 shrink-0 text-primary" />{s.hours}</p></TextCard><TextCard title="Course enquiries"><p>Not sure where to begin? Send us a few details and an admissions counsellor will get back to you.</p><p className="mt-4"><ExternalLink href="/enquiry">Go to the enquiry form</ExternalLink></p></TextCard></div>{s.map_embed && <div className="mt-8 overflow-hidden border border-line bg-card"><iframe title={`Map to ${s.academy_name}`} src={s.map_embed} loading="lazy" referrerPolicy="no-referrer-when-downgrade" className="h-80 w-full border-0" /></div>}</PublicSite>;
}
