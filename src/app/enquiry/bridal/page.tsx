import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSetting, getSettings } from "@/modules/settings/service";
import { EnquiryPage } from "@/components/enquiry/enquiry-page";

export async function generateMetadata(): Promise<Metadata> {
  return { title: `Bridal enquiry · ${await getSetting("academy_name")}` };
}

/** Public bridal and events enquiry form. Leads land in the Bridal pipeline. Hidden when the parlour is switched off. */
export default async function BridalEnquiryPage({ searchParams }: PageProps<"/enquiry/bridal">) {
  if (!(await getSettings()).feature_parlour) notFound();
  return <EnquiryPage searchParams={await searchParams} landing="/enquiry/bridal" bridal />;
}
