import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, CheckIcon, LockClosedIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatINR, toNumber } from "@/lib/money";
import { readSession } from "@/lib/auth/session";
import { getSettings } from "@/modules/settings/service";
import { onlinePrice, quote } from "@/modules/learning/checkout";
import { checkoutNeedsCode } from "@/modules/learning/checkout-actions";
import { courseImage } from "@/content/site";
import { BrandStyle } from "@/components/brand-style";
import { Wordmark } from "@/components/wordmark";
import { duration, Photo } from "@/components/public-site";
import { CheckoutForm } from "./checkout-form";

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

/** Buying an online course (docs/modules/02-online-learning.md § 3). */
export default async function CheckoutPage({ params }: Props) {
  const { slug } = await params;
  const [course, settings] = await Promise.all([getCourse(slug), getSettings()]);
  if (!course) notFound();
  const session = await readSession("STUDENT");
  const me = session?.studentId ? await db.student.findUnique({ where: { id: session.studentId }, select: { name: true, phone: true, email: true, state: true } }) : null;
  const q = await quote(course, 0, me?.state ?? null);
  const gstRate = toNumber(course.gstRate);
  const mrp = toNumber(course.mrp);
  const price = onlinePrice(course);
  const perks = [
    course.accessDays ? `${course.accessDays} days of access` : "Lifetime access",
    "Watch on your phone, any time",
    "Quizzes, practical assignments and trainer feedback",
    "Certificate when you complete the course",
  ];

  return (
    <main className="min-h-screen bg-surface text-ink" style={{ fontFamily: "var(--font-store, inherit)" }}>
      <BrandStyle settings={settings} />
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex h-[72px] max-w-6xl items-center justify-between px-5">
          <Link href="/"><Wordmark name={settings.academy_name} logo={settings.logo} caption="Beauty Academy" /></Link>
          <span className="inline-flex items-center gap-2 text-sm font-medium text-muted"><LockClosedIcon className="size-4" /> Secure checkout</span>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-5 pb-20 pt-8">
        <Link href={`/courses/${course.slug}`} className="inline-flex items-center gap-2 text-sm font-medium text-muted hover:text-primary"><ArrowLeftIcon className="size-4" /> Back to course</Link>

        <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_420px]">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.22em] text-primary">Checkout</p>
            <h1 className="mt-4 font-serif text-5xl font-semibold leading-[1.02] text-secondary sm:text-6xl">Start learning <em className="text-primary">today.</em></h1>
            <p className="mt-5 max-w-lg text-lg leading-8 text-muted">Your details are used for your invoice and your student portal. You sign in with this phone number.</p>
            <div className="mt-8 max-w-xl rounded-[2rem] border border-line bg-card p-7">
              {course._count.sections === 0 ? (
                <p className="text-sm leading-6 text-muted">The lessons of this course are being prepared. <Link href="/enquiry" className="font-semibold text-primary">Enquire</Link> and we&apos;ll tell you when it opens.</p>
              ) : (
                <CheckoutForm
                  courseId={course.id}
                  needsCode={!me && (await checkoutNeedsCode())}
                  total={formatINR(q.total)}
                  prefill={{ name: me?.name ?? "", phone: me?.phone.replace(/^\+91/, "") ?? "", email: me?.email ?? "", state: me?.state ?? "" }}
                />
              )}
            </div>
          </div>

          <aside className="h-fit overflow-hidden rounded-[2rem] border border-line bg-card shadow-soft lg:sticky lg:top-8">
            <Photo src={courseImage(course.image, course.name, course.category.name)} className="h-44" />
            <div className="p-7">
              <p className="text-xs font-bold uppercase tracking-[.18em] text-primary">{course.category.name}</p>
              <h2 className="mt-2 font-serif text-3xl font-semibold leading-tight text-secondary">{course.name}</h2>
              <p className="mt-1 text-sm text-muted">{duration(course.durationValue, course.durationUnit)} · online course</p>

              <dl className="mt-6 space-y-3 border-y border-line py-5 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-muted">Course price</dt>
                  <dd className="font-medium">{mrp > price && <s className="mr-2 text-muted">{formatINR(mrp)}</s>}{formatINR(price)}</dd>
                </div>
                {gstRate > 0 && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted">GST {gstRate}% {course.gstInclusive ? "(included)" : ""}</dt>
                    <dd className="font-medium">{formatINR(q.gst)}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-4 pt-2 text-lg font-semibold text-secondary"><dt>Total</dt><dd>{formatINR(q.total)}</dd></div>
              </dl>
              <ul className="mt-5 space-y-2 text-sm text-muted">
                {perks.map((p) => <li key={p} className="flex gap-2"><CheckIcon className="size-5 shrink-0 text-primary" />{p}</li>)}
              </ul>
              {settings.learning_refund_days > 0 && <p className="mt-5 text-xs leading-5 text-muted">Refundable within {settings.learning_refund_days} days if you have completed less than {settings.learning_refund_max_percent}% of the course. <Link href="/policies/refunds" className="underline">Refund policy</Link></p>}
            </div>
          </aside>
        </div>
      </section>
    </main>
  );
}
