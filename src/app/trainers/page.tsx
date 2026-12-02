import type { Metadata } from "next";
import { db } from "@/lib/db";
import { PublicCta, PublicSite, TextCard } from "@/components/public-site";
import { getSettings } from "@/modules/settings/service";

export const metadata: Metadata = { title: "Our trainers" };
export default async function TrainersPage() {
  const s = await getSettings();
  const trainers = await db.trainer.findMany({ where: { showOnSite: true, isActive: true, staff: { isActive: true } }, orderBy: { staff: { name: "asc" } }, select: { bio: true, specialisations: true, experienceYears: true, instagram: true, staff: { select: { name: true, role: { select: { name: true } } } } } });
  return <PublicSite settings={s} eyebrow="MEET YOUR MENTORS" title="Learn from people who love the craft." intro="Our trainers bring practical experience, patient guidance and a shared belief that confidence grows with every session.">{trainers.length ? <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{trainers.map((t) => <TextCard key={t.staff.name} title={t.staff.name}><p>{t.specialisations || "Beauty arts"}{t.experienceYears ? ` · ${t.experienceYears} years of experience` : ""}</p>{t.bio && <p className="mt-3">{t.bio}</p>}{t.instagram && <a className="mt-4 inline-block font-semibold text-primary" href={`https://instagram.com/${t.instagram.replace(/^@/, "")}`} target="_blank" rel="noreferrer">Instagram profile ↗</a>}</TextCard>)}</div> : <div className="grid gap-6 md:grid-cols-2"><TextCard title="Guidance at every step">Our team helps you build skills through guided practice, useful feedback and a welcoming learning environment.</TextCard><TextCard title="Ask us about trainers">Contact admissions to learn about the mentors and specialists teaching your chosen course.</TextCard></div>}<div className="mt-10"><PublicCta /></div></PublicSite>;
}
