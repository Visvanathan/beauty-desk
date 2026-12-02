import type { Metadata } from "next";
import { getSettings } from "@/modules/settings/service";
import { BrandStyle } from "@/components/brand-style";
import { PublicHeader, PublicFooter } from "@/components/public-site";
import { otpDriver } from "@/modules/otp/service";
import { StudentLoginForm } from "./student-login-form";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSettings();
  return { title: `Student login · ${settings.academy_name}`, robots: { index: false, follow: false } };
}

export default async function StudentLoginPage() {
  const settings = await getSettings();
  return (
    <main className="min-h-screen bg-surface px-5 py-8 text-ink">
      <BrandStyle settings={settings} />
      <PublicHeader settings={settings} />
      <section className="mx-auto grid max-w-5xl items-center gap-12 py-12 md:grid-cols-[1fr_.85fr] md:py-20">
        <div>
          <p className="text-xs font-bold tracking-[.2em] text-primary">YOUR LEARNING, ALL IN ONE PLACE</p>
          <h1 className="mt-5 font-[family-name:var(--font-cormorant)] text-6xl leading-[.95] text-secondary">Welcome<br /><em className="text-primary">back.</em></h1>
          <p className="mt-5 max-w-md leading-7 text-muted">Sign in with your phone number, or scan the welcome QR on your admission slip.</p>
        </div>
        <div className="rounded-3xl border border-line bg-card p-7 shadow-soft sm:p-9">
          <p className="text-xs font-bold tracking-[.18em] text-primary">STUDENT PORTAL</p>
          <h2 className="mt-3 text-2xl font-semibold text-secondary">Student sign in</h2>
          <StudentLoginForm otp={otpDriver() !== null} />
        </div>
      </section>
      <PublicFooter settings={settings} />
    </main>
  );
}
