import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftIcon, CalendarDaysIcon, CreditCardIcon, IdentificationIcon } from "@heroicons/react/24/outline";
import { getSettings } from "@/modules/settings/service";
import { otpDriver } from "@/modules/otp/service";
import { isDemoMode } from "@/lib/demo";
import { DEMO_CLIENT } from "@/lib/demo-accounts";
import { SITE_IMAGES } from "@/content/site";
import { BrandStyle } from "@/components/brand-style";
import { Wordmark } from "@/components/wordmark";
import { StudentLoginForm } from "./student-login-form";
import { ClientLoginForm } from "./client-login-form";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSettings();
  return { title: `Log in · ${settings.academy_name}`, robots: { index: false, follow: false }, referrer: "no-referrer" };
}

const FEATURES = [
  { icon: CalendarDaysIcon, text: "Your batch timetable" },
  { icon: CreditCardIcon, text: "Fees, receipts and online payment" },
  { icon: IdentificationIcon, text: "Your student ID card" },
];

/** Sign-in for students and parlour clients (?as=client). */
export default async function StudentLoginPage({ searchParams }: PageProps<"/login">) {
  const [settings, params] = await Promise.all([getSettings(), searchParams]);
  // regular clients sign in to see their appointments and bills; new customers book as guests at /book
  const asClient = params.as === "client" && settings.feature_parlour;
  const otp = otpDriver() !== null;
  const switchHref = (client: boolean) => `/login${client ? "?as=client" : ""}`;

  return (
    <main className="grid min-h-screen bg-surface text-ink lg:grid-cols-2" style={{ fontFamily: "var(--font-store, inherit)" }}>
      <BrandStyle settings={settings} />

      <section className="flex flex-col px-6 py-8 sm:px-12 lg:px-16">
        <div className="flex items-center justify-between">
          <Link href="/"><Wordmark name={settings.academy_name} logo={settings.logo} caption="Beauty Academy" /></Link>
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-medium text-muted hover:text-primary"><ArrowLeftIcon className="size-4" /> Website</Link>
        </div>

        <div className="mx-auto my-auto w-full max-w-md py-12">
          <p className="text-xs font-bold uppercase tracking-[.22em] text-primary">{asClient ? "Clients" : "Student portal"}</p>
          <h1 className="mt-4 font-serif text-5xl font-semibold leading-tight text-secondary">Welcome back.</h1>
          <p className="mt-3 text-[15px] leading-7 text-muted">
            {asClient
              ? "Log in with your phone number and password to see your appointments, bills and packages."
              : "Log in with the phone number you gave at admission, or your student ID and password."}
          </p>

          {settings.feature_parlour && (
            <div className="mt-8 grid grid-cols-2 rounded-full border border-line bg-card p-1 text-sm font-semibold">
              <Link href={switchHref(false)} className={!asClient ? "rounded-full bg-secondary py-2.5 text-center text-white" : "py-2.5 text-center text-muted hover:text-secondary"}>Student</Link>
              <Link href={switchHref(true)} className={asClient ? "rounded-full bg-secondary py-2.5 text-center text-white" : "py-2.5 text-center text-muted hover:text-secondary"}>Client</Link>
            </div>
          )}

          {asClient ? <ClientLoginForm otp={otp} demo={isDemoMode() ? DEMO_CLIENT : undefined} /> : <StudentLoginForm otp={otp} next={typeof params.next === "string" && /^\/portal(\/[\w\-/]*)?$/.test(params.next) ? params.next : ""} />}

          <p className="mt-10 text-center text-sm text-muted">
            {asClient ? <>New here? <Link href="/book" className="font-semibold text-primary hover:underline">Book without logging in</Link>.</> : "New student? Ask the front desk to set up your portal login."}
          </p>
        </div>

        <p className="text-xs text-muted">
          Staff? <Link href="/admin/login" className="font-semibold text-primary hover:underline">Log in to the admin panel</Link>
        </p>
      </section>

      <section className="relative hidden overflow-hidden bg-secondary lg:block">
        <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `linear-gradient(180deg, rgba(20,16,13,.1), rgba(20,16,13,.75)), url("${SITE_IMAGES.login}")` }} />
        <div className="absolute inset-x-0 bottom-0 p-14 text-white">
          <h2 className="max-w-md font-serif text-5xl font-semibold leading-tight">Everything for your course, in one place.</h2>
          <ul className="mt-8 space-y-4">
            {FEATURES.map((f) => (
              <li key={f.text} className="flex items-center gap-4 text-[15px]">
                <span className="grid size-10 place-items-center rounded-full bg-white/15 backdrop-blur"><f.icon className="size-5" /></span>{f.text}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </main>
  );
}
