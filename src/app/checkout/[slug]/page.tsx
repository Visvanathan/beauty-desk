import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { toNumber } from "@/lib/money";
import { readSession } from "@/lib/auth/session";
import { getSettings } from "@/modules/settings/service";
import { onlinePrice, quote } from "@/modules/learning/checkout";
import { checkout, checkoutNeedsCode } from "@/modules/learning/checkout-actions";
import { courseImage } from "@/content/site";
import { duration } from "@/components/public-site";
import { CheckoutView } from "../checkout-view";

type Props = PageProps<"/checkout/[slug]">;

async function getCourse(slug: string) {
  return db.course.findFirst({
    where: { slug, status: "PUBLISHED", mode: { in: ["ONLINE", "HYBRID"] } },
    select: {
      id: true, name: true, slug: true, summary: true, image: true, fee: true, kitFee: true, registrationFee: true, gstRate: true, gstInclusive: true, mrp: true, accessDays: true,
      durationValue: true, durationUnit: true, mode: true, category: { select: { name: true } },
      _count: { select: { sections: true } },
    },
  });
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const course = await getCourse(slug);
  return { title: course ? `Buy ${course.name}` : "Checkout", robots: { index: false, follow: false } };
}

/** Buying an online course, or enrolling in a free one (docs/modules/02-online-learning.md § 2–3). */
export default async function CheckoutPage({ params }: Props) {
  const { slug } = await params;
  const [course, settings] = await Promise.all([getCourse(slug), getSettings()]);
  if (!course) notFound();
  const session = await readSession("STUDENT");
  const me = session?.studentId ? await db.student.findUnique({ where: { id: session.studentId }, select: { name: true, phone: true, email: true, state: true } }) : null;
  const q = await quote({ kind: "course", course }, 0, me?.state ?? null);
  const gstRate = toNumber(course.gstRate);
  const price = onlinePrice(course);
  const free = price <= 0;

  return (
    <CheckoutView
      settings={settings}
      back={{ href: `/courses/${course.slug}`, label: "Back to course" }}
      image={courseImage(course.image, course.name, course.category.name)}
      eyebrow={course.category.name}
      title={course.name}
      subtitle={`${duration(course.durationValue, course.durationUnit)} · online course`}
      rows={free ? [] : [{ label: "Course price", amount: price, mrp: toNumber(course.mrp) }, ...(gstRate > 0 ? [{ label: `GST ${gstRate}% ${course.gstInclusive ? "(included)" : ""}`, amount: q.gst }] : [])]}
      total={q.total}
      perks={[course.accessDays ? `${course.accessDays} days of access` : "Lifetime access", "Watch on your phone, any time", "Quizzes, practical assignments and trainer feedback", "Certificate when you complete the course"]}
      form={course._count.sections === 0 ? null : {
        action: checkout.bind(null, course.id),
        needsCode: !me && (await checkoutNeedsCode()),
        free,
        prefill: { name: me?.name ?? "", phone: me?.phone.replace(/^\+91/, "") ?? "", email: me?.email ?? "", state: me?.state ?? "" },
      }}
      notReady={<p className="text-sm leading-6 text-muted">The lessons of this course are being prepared. <Link href="/enquiry" className="font-semibold text-primary">Enquire</Link> and we&apos;ll tell you when it opens.</p>}
    />
  );
}
