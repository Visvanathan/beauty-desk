import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentStaff } from "@/lib/auth/session";
import { demoLogins } from "@/lib/demo";
import { getSettings } from "@/modules/settings/service";
import { Wordmark } from "@/components/wordmark";
import { StaffSignIn } from "./staff-signin";
import { DemoAccounts } from "./demo-accounts";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default async function StaffLoginPage({ searchParams }: PageProps<"/admin/login">) {
  if (await currentStaff()) redirect("/admin");
  const [{ next }, settings] = await Promise.all([searchParams, getSettings()]);
  const nextPath = typeof next === "string" ? next : undefined;
  const demo = demoLogins();

  return (
    <main
      className="flex min-h-screen flex-col items-center justify-center px-4 py-12"
      style={{ background: "radial-gradient(800px 400px at 50% 0%, color-mix(in oklab, var(--color-primary) 8%, transparent), transparent 70%), var(--color-gray-50)" }}
    >
      <div className={demo ? "grid w-full max-w-5xl items-start justify-items-center gap-6 lg:grid-cols-2" : "flex w-full justify-center"}>
        <section className="w-full max-w-lg rounded-xl bg-white px-6 py-12 shadow-sm ring-1 ring-gray-950/5 sm:px-12">
          <div className="mb-4 flex justify-center">
            <Wordmark name={settings.academy_name} logo={settings.logo} caption="Admin panel" size="lg" />
          </div>
          <h1 className="text-center text-2xl font-bold tracking-tight text-gray-950">Staff sign in</h1>
          <p className="mb-8 mt-1 text-center text-sm text-gray-500">For the owner and staff: trainers, counsellors, desk, stylists and others.</p>
          <StaffSignIn
            next={nextPath}
            qr={settings.qr_login_staff}
            password={settings.staff_password_login ? "on" : "owners"}
            showLink={process.env.QR_DEV_SHOW_LINK === "1" && process.env.NODE_ENV !== "production"}
          />
          <p className="mt-6 text-center text-[13px]">
            <Link href="/" className="font-semibold text-primary-600 hover:underline">&larr; Back to website</Link>
          </p>
        </section>
        {demo && <DemoAccounts logins={demo} next={nextPath} />}
      </div>
    </main>
  );
}
