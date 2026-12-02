import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { PublicSite } from "@/components/public-site";
import { getSettings } from "@/modules/settings/service";

export const metadata: Metadata = { title: "Gallery" };
export default async function GalleryPage() {
  const [s, courses] = await Promise.all([getSettings(), db.course.findMany({ where: { status: "PUBLISHED", image: { not: null } }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { name: true, slug: true, image: true, category: { select: { name: true } } } })]);
  return <PublicSite settings={s} eyebrow="A GLIMPSE OF WHAT WE DO" title="A little inspiration for your next chapter." intro="Explore the crafts you can learn at our academy. Each programme is built around practical skills and the joy of creating.">{courses.length ? <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{courses.map((c) => <Link href={`/courses/${c.slug}`} key={c.slug} className="group overflow-hidden border border-line bg-card"><div className="h-64 bg-[#ead4c5] bg-cover bg-center transition duration-500 group-hover:scale-[1.02]" style={{ backgroundImage: `url("${c.image}")` }} /><div className="p-5"><span className="text-[10px] font-bold tracking-widest text-primary">{c.category.name}</span><h2 className="mt-2 font-[family-name:var(--font-cormorant)] text-2xl text-secondary">{c.name}</h2></div></Link>)}</div> : <div className="border border-line bg-card p-8 text-sm leading-7 text-muted">Our course gallery is being refreshed. <Link className="font-semibold text-primary" href="/courses">Explore the programmes</Link> and see what you could learn.</div>}</PublicSite>;
}
