import type { Metadata } from "next";
import { getSetting } from "@/modules/settings/service";
import { EnquiryPage } from "@/components/enquiry/enquiry-page";

export async function generateMetadata(): Promise<Metadata> {
  return { title: `Enquire · ${await getSetting("academy_name")}` };
}

/** Public enquiry form. Links can pre-select a course (?course=3) and carry UTM tags from ads. */
export default async function PublicEnquiryPage({ searchParams }: PageProps<"/enquiry">) {
  return <EnquiryPage searchParams={await searchParams} landing="/enquiry" />;
}
