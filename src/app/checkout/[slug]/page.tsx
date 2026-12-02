import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, CheckIcon, LockClosedIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatINR } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { courseImage } from "@/content/site";
import { BrandStyle } from "@/components/brand-style";
import { Wordmark } from "@/components/wordmark";
import { btn, duration, Photo } from "@/components/public-site";

type Props = PageProps<"/checkout/[slug]">;

async function getCourse(slug: string) {
  return db.course.findFirst({
    where: { slug, status: "PUBLISHED", mode: { in: ["ONLINE", "HYBRID"] } },
    select: { id: true, name: true, slug: true, summary: true, image: true, fee: true, registrationFee: true, durationValue: true, durationUnit: true, mode: true, category: { select: { name: true } } },
  });
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const course = await getCourse(slug);
  return { title: course ? `Enrol in ${course.name}` : "Course enrolment", robots: { index: false, follow: false } };
}

const STEPS = [
  { title: "Send your request", text: "Takes under a minute. Just your name, phone number and preferred batch timing." },
  { title: "We call you back", text: "A counsellor confirms your seat, start date and the payment plan that suits you." },
  { title: "Pay and start learning", text: "Pay securely online or at the studio. Your portal login and timetable arrive straight away." },
];

export default async function CheckoutPage({ params }: Props) {
  const { slug } = await params;
  const [course, settings] = await Promise.all([getCourse(slug), getSettings()]);
  if (!course) notFound();
  const amount = Number(course.fee) + Number(course.registrationFee);

  return (
    <main className="min-h-screen bg-surface text-ink" style={{ fontFamily: "var(--font-store, inherit)" }}>
      <BrandStyle settings={settings} />
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex h-[72px] max-w-6xl items-center justify-between px-5">
          <Link href="/"><Wordmark name={settings.academy_name} logo={settings.logo} caption="Beauty Academy" /></Link>
          <span className="inline-flex items-center gap-2 text-sm font-medium text-muted"><LockClosedIcon className="size-4" /> Secure enrolment</span>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-5 pb-20 pt-8">
        <Link href={`/courses/${course.slug}`} className="inline-flex items-center gap-2 text-sm font-medium text-muted hover:text-primary"><ArrowLeftIcon className="size-4" /> Back to course</Link>

        <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_420px]">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.22em] text-primary">Enrolment</p>
            <h1 className="mt-4 font-serif text-5xl font-semibold leading-[1.02] text-secondary sm:text-6xl">You&apos;re one step <em className="text-primary">closer.</em></h1>
            <p className="mt-5 max-w-lg text-lg leading-8 text-muted">Reserve your place in <b className="font-semibold text-secondary">{course.name}</b>. Nothing is charged until a counsellor has confirmed your batch with you.</p>

            <ol className="mt-10 space-y-4">
              {STEPS.map((s, i) => (
                <li key={s.title} className="flex gap-5 rounded-3xl border border-line bg-card p-6">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-sm font-bold text-white">{i + 1}</span>
                  <div>
                    <h2 className="font-semibold text-secondary">{s.title}</h2>
                    <p className="mt-1 text-sm leading-6 text-muted">{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <aside className="h-fit overflow-hidden rounded-[2rem] border border-line bg-card shadow-soft lg:sticky lg:top-8">
            <Photo src={courseImage(course.image, course.name, course.category.name)} className="h-44" />
            <div className="p-7">
              <p className="text-xs font-bold uppercase tracking-[.18em] text-primary">{course.category.name}</p>
              <h2 className="mt-2 font-serif text-3xl font-semibold leading-tight text-secondary">{course.name}</h2>
              <p className="mt-1 text-sm text-muted">{duration(course.durationValue, course.durationUnit)} · {course.mode === "ONLINE" ? "online" : "studio + online"}</p>

              <dl className="mt-6 space-y-3 border-y border-line py-5 text-sm">
                <div className="flex justify-between gap-4"><dt className="text-muted">Course fee</dt><dd className="font-medium">{formatINR(course.fee)}</dd></div>
                {Number(course.registrationFee) > 0 && <div className="flex justify-between gap-4"><dt className="text-muted">Registration fee</dt><dd className="font-medium">{formatINR(course.registrationFee)}</dd></div>}
                <div className="flex justify-between gap-4 pt-2 text-lg font-semibold text-secondary"><dt>Total</dt><dd>{formatINR(amount)}</dd></div>
              </dl>
              <ul className="mt-5 space-y-2 text-sm text-muted">
                <li className="flex gap-2"><CheckIcon className="size-5 text-primary" />Instalment plans available</li>
                <li className="flex gap-2"><CheckIcon className="size-5 text-primary" />Taxes confirmed before payment</li>
              </ul>

              <Link href={`/enquiry?course=${course.id}`} className={`${btn} mt-7 w-full`}>Reserve my seat</Link>
              <p className="mt-3 text-center text-xs text-muted">No payment is taken on this step.</p>
            </div>
          </aside>
        </div>
      </section>
    </main>
  );
}
