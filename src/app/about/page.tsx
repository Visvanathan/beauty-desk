import type { Metadata } from "next";
import { PublicCta, PublicSite, TextCard } from "@/components/public-site";
import { getSettings } from "@/modules/settings/service";

export const metadata: Metadata = { title: "About" };
export default async function AboutPage() {
  const settings = await getSettings();
  return <PublicSite settings={settings} eyebrow="A PLACE TO LEARN AND GROW" title={`Beauty skills. A future of your own.`} intro={`${settings.academy_name} is a place to turn curiosity into confident, practical work. Learn at your pace, practise with purpose and take your next step with support from our team.`}><div className="grid gap-6 md:grid-cols-2"><TextCard title="Learn by doing">Beauty is a hands-on craft. Our learning approach centres on guided practice, thoughtful feedback and the confidence that comes from building real skills.</TextCard><TextCard title="Find your own path">Explore makeup, hair, skin and nail programmes, then talk with admissions about the format, schedule and next steps that suit you.</TextCard></div><div className="mt-10"><PublicCta /></div></PublicSite>;
}
