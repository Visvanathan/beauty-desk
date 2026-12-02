import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSetting } from "@/modules/settings/service";
import { EnquiryPage } from "@/components/enquiry/enquiry-page";

export async function generateMetadata(): Promise<Metadata> {
  return { title: `Enquire · ${await getSetting("academy_name")}`, robots: { index: false } };
}

/**
 * The page a poster's QR opens. Every visit counts as a scan, and leads from it are tagged
 * with the poster. A switched-off poster sends people to the normal enquiry form.
 */
export default async function PosterEnquiryPage({ params, searchParams }: PageProps<"/e/[slug]">) {
  const { slug } = await params;
  const poster = await db.enquiryPoster.findUnique({ where: { slug }, select: { id: true, slug: true, headline: true, courseId: true, branchId: true, isActive: true } });
  if (!poster) notFound();
  if (!poster.isActive) redirect("/enquiry");
  await db.enquiryPoster.update({ where: { id: poster.id }, data: { scans: { increment: 1 } } });
  return <EnquiryPage searchParams={await searchParams} landing={`/e/${slug}`} poster={poster} />;
}
