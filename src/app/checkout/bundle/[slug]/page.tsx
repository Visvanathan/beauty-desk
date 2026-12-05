import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { toNumber } from "@/lib/money";
import { readSession } from "@/lib/auth/session";
import { getSettings } from "@/modules/settings/service";
import { onlinePrice, quote } from "@/modules/learning/checkout";
import { checkoutBundle, checkoutNeedsCode } from "@/modules/learning/checkout-actions";
import { bundleSaving } from "@/modules/learning/rules";
import { courseImage } from "@/content/site";
import { CheckoutView } from "../../checkout-view";

type Props = PageProps<"/checkout/bundle/[slug]">;

async function getBundle(slug: string) {
  const bundle = await db.bundle.findFirst({ where: { slug, isActive: true } });
  if (!bundle) return null;
  const rows = await db.course.findMany({
    where: { id: { in: bundle.courseIds }, status: "PUBLISHED", mode: { in: ["ONLINE", "HYBRID"] } },
    select: { id: true, name: true, image: true, fee: true, kitFee: true, registrationFee: true, gstRate: true, gstInclusive: true, accessDays: true, category: { select: { name: true } } },
  });
  const courses = bundle.courseIds.map((id) => rows.find((c) => c.id === id)).filter((c): c is NonNullable<typeof c> => !!c);
  return courses.length >= 2 && courses.length === bundle.courseIds.length ? { bundle, courses } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await getBundle((await params).slug);
  return { title: found ? `Buy ${found.bundle.name}` : "Checkout", robots: { index: false, follow: false } };
}

/** Buying a bundle of online courses at one price (docs/modules/02-online-learning.md § 3 Bundles). */
export default async function BundleCheckoutPage({ params }: Props) {
  const [found, settings] = await Promise.all([getBundle((await params).slug), getSettings()]);
  if (!found) notFound();
  const { bundle, courses } = found;
  const session = await readSession("STUDENT");
  const me = session?.studentId ? await db.student.findUnique({ where: { id: session.studentId }, select: { name: true, phone: true, email: true, state: true } }) : null;
  const q = await quote({ kind: "bundle", bundle, courses }, 0, me?.state ?? null);
  const price = toNumber(bundle.price);
  const separately = courses.reduce((a, c) => a + onlinePrice(c), 0);
  const saving = bundleSaving(separately, price);
  const gstRate = toNumber(bundle.gstRate);
  const first = courses[0];

  return (
    <CheckoutView
      settings={settings}
      back={{ href: "/courses", label: "All courses" }}
      image={bundle.image ?? courseImage(first.image, first.name, first.category.name)}
      eyebrow={`Bundle · ${courses.length} courses`}
      title={bundle.name}
      subtitle={saving ? `Save ${saving.percent}% against buying them one by one` : "Online courses together"}
      includes={courses.map((c) => c.name)}
      rows={[{ label: "Bundle price", amount: price, mrp: toNumber(bundle.mrp) || separately }, ...(gstRate > 0 ? [{ label: `GST ${gstRate}% ${bundle.gstInclusive ? "(included)" : ""}`, amount: q.gst }] : [])]}
      total={q.total}
      perks={["Each course in your student portal", "Access as set for each course", "Quizzes, practical assignments and trainer feedback", "A certificate for each course you complete"]}
      form={{
        action: checkoutBundle.bind(null, bundle.id),
        needsCode: !me && (await checkoutNeedsCode()),
        free: false,
        prefill: { name: me?.name ?? "", phone: me?.phone.replace(/^\+91/, "") ?? "", email: me?.email ?? "", state: me?.state ?? "" },
      }}
    />
  );
}
