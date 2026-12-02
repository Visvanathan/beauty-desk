import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requestIp } from "@/lib/auth/session";
import { onceADay } from "@/lib/scan-once";
import { getSetting } from "@/modules/settings/service";
import { EnquiryPage } from "@/components/enquiry/enquiry-page";

export async function generateMetadata(): Promise<Metadata> {
  return { title: `Enquire · ${await getSetting("academy_name")}`, robots: { index: false } };
}

/** A link preview / hover fetch is not a person looking at the poster. */
function isPrefetch(h: Headers) {
  return h.get("next-router-prefetch") === "1" || (h.get("purpose") ?? "").includes("prefetch") || (h.get("sec-purpose") ?? "").includes("prefetch");
}

/**
 * The page a poster's QR opens. A visit counts as a scan once per visitor per day (see
 * `onceADay`), and leads from it are tagged with the poster. A switched-off poster sends
 * people to the normal enquiry form.
 */
export default async function PosterEnquiryPage({ params, searchParams }: PageProps<"/e/[slug]">) {
  const { slug } = await params;
  const poster = await db.enquiryPoster.findUnique({ where: { slug }, select: { id: true, slug: true, headline: true, courseId: true, branchId: true, isActive: true } });
  if (!poster) notFound();
  if (!poster.isActive) redirect("/enquiry");
  if (!isPrefetch(await headers()) && onceADay(`poster:${poster.id}:${(await requestIp()) ?? "unknown"}`)) {
    await db.enquiryPoster.update({ where: { id: poster.id }, data: { scans: { increment: 1 } } });
  }
  return <EnquiryPage searchParams={await searchParams} landing={`/e/${slug}`} poster={poster} />;
}
