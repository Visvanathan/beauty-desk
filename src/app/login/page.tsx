import type { Metadata } from "next";
import Link from "next/link";
import { getSettings } from "@/modules/settings/service";
import { BrandStyle } from "@/components/brand-style";
import { PublicHeader, PublicFooter } from "@/components/public-site";
import { otpDriver } from "@/modules/otp/service";
import { StudentLoginForm } from "./student-login-form";
import { ClientLoginForm } from "./client-login-form";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSettings();
  return { title: `Sign in · ${settings.academy_name}`, robots: { index: false, follow: false }, referrer: "no-referrer" };
}

/** Sign-in for students and parlour clients (?as=client). `next` is a scanned QR sign-in code to return to. */
export default async function StudentLoginPage({ searchParams }: PageProps<"/login">) {
  const [settings, params] = await Promise.all([getSettings(), searchParams]);
  const next = typeof params.next === "string" && /^\/q\/L[A-Za-z0-9_-]{22}$/.test(params.next) ? params.next : undefined;
  const asClient = params.as === "client" && settings.feature_parlour;
  const otp = otpDriver() !== null;
  const showLink = process.env.QR_DEV_SHOW_LINK === "1" && process.env.NODE_ENV !== "production";
  const switchHref = (client: boolean) => `/login${client ? "?as=client" : ""}${next ? `${client ? "&" : "?"}next=${encodeURIComponent(next)}` : ""}`;
  return (
    <main className="min-h-screen bg-surface px-5 py-8 text-ink">
      <BrandStyle settings={settings} />
      <PublicHeader settings={settings} />
      <section className="mx-auto grid max-w-5xl items-center gap-12 py-12 md:grid-cols-[1fr_.85fr] md:py-20">
        <div>
          <p className="text-xs font-bold tracking-[.2em] text-primary">YOUR LEARNING, ALL IN ONE PLACE</p>
          <h1 className="mt-5 font-[family-name:var(--font-cormorant)] text-6xl leading-[.95] text-secondary">Welcome<br /><em className="text-primary">back.</em></h1>
          <p className="mt-5 max-w-md leading-7 text-muted">
            {asClient ? "Sign in with your phone number to see your bookings and offers." : "On a computer, scan the code with your phone. On your phone, sign in with your number, or scan the welcome QR on your admission slip."}
          </p>
        </div>
        <div className="rounded-3xl border border-line bg-card p-7 shadow-soft sm:p-9">
          <p className="text-xs font-bold tracking-[.18em] text-primary">{asClient ? "PARLOUR CLIENTS" : "STUDENT PORTAL"}</p>
          <h2 className="mt-3 text-2xl font-semibold text-secondary">{asClient ? "Client sign in" : "Student sign in"}</h2>
          {asClient ? <ClientLoginForm otp={otp} qr={settings.qr_login_client} next={next} showLink={showLink} /> : <StudentLoginForm otp={otp} qr={settings.qr_login_student} next={next} showLink={showLink} />}
          {settings.feature_parlour && !next && (
            <p className="mt-6 text-center text-sm text-muted">
              {asClient ? "A student? " : "A parlour client? "}
              <Link href={switchHref(!asClient)} className="font-semibold text-primary hover:underline">
                {asClient ? "Student sign in" : "Client sign in"}
              </Link>
            </p>
          )}
        </div>
      </section>
      <PublicFooter settings={settings} />
    </main>
  );
}
