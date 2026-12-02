import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BanknotesIcon, ClipboardDocumentCheckIcon, FunnelIcon, UserPlusIcon } from "@heroicons/react/24/outline";
import { currentStaff } from "@/lib/auth/session";
import { demoLogins } from "@/lib/demo";
import { getSettings } from "@/modules/settings/service";
import { Wordmark } from "@/components/wordmark";
import { LoginForm } from "./login-form";
import { DemoAccounts } from "./demo-accounts";

export const metadata: Metadata = { title: "Staff sign in", robots: { index: false } };

const POINTS = [
  { icon: FunnelIcon, text: "Enquiries and follow-ups" },
  { icon: UserPlusIcon, text: "Admissions and students" },
  { icon: BanknotesIcon, text: "Fees, receipts and refunds" },
  { icon: ClipboardDocumentCheckIcon, text: "Batches and attendance" },
];

export default async function StaffLoginPage({ searchParams }: PageProps<"/admin/login">) {
  if (await currentStaff()) redirect("/admin");
  const [{ next }, settings] = await Promise.all([searchParams, getSettings()]);
  const nextPath = typeof next === "string" ? next : undefined;
  const demo = demoLogins();

  return (
    <main className="grid min-h-screen bg-gray-50 lg:grid-cols-[420px_1fr] xl:grid-cols-[480px_1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-gray-950 p-10 text-white lg:flex">
        <div aria-hidden className="absolute -left-24 -top-24 size-80 rounded-full bg-primary-600/40 blur-3xl" />
        <div aria-hidden className="absolute -bottom-32 -right-20 size-80 rounded-full bg-primary-600/20 blur-3xl" />
        <div className="relative">
          <p className="text-xs font-bold uppercase tracking-[.2em] text-white/50">Admin panel</p>
          <h2 className="mt-4 text-3xl font-bold leading-tight tracking-tight">Run the whole academy from one place.</h2>
          <ul className="mt-10 space-y-4">
            {POINTS.map((p) => (
              <li key={p.text} className="flex items-center gap-3 text-sm text-white/80">
                <span className="grid size-9 place-items-center rounded-lg bg-white/10"><p.icon className="size-5" /></span>{p.text}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-white/40">Each role sees only the areas it needs.</p>
      </aside>

      <div className="flex flex-col items-center justify-center px-4 py-12">
        <div className={demo ? "grid w-full max-w-5xl items-start justify-items-center gap-6 xl:grid-cols-2" : "flex w-full justify-center"}>
          <section className="w-full max-w-md rounded-2xl bg-white px-6 py-10 shadow-sm ring-1 ring-gray-950/5 sm:px-10">
            <Wordmark name={settings.academy_name} logo={settings.logo} caption="Admin panel" size="lg" />
            <h1 className="mt-8 text-2xl font-bold tracking-tight text-gray-950">Sign in</h1>
            <p className="mb-8 mt-1 text-sm text-gray-500">For the owner and staff: trainers, counsellors, front desk and stylists.</p>
            <LoginForm next={nextPath} />
            <div className="mt-8 flex justify-between border-t border-gray-950/5 pt-6 text-[13px]">
              <Link href="/" className="font-semibold text-primary-600 hover:underline">&larr; Website</Link>
              <Link href="/login" className="text-gray-500 hover:text-gray-700">Student login</Link>
            </div>
          </section>
          {demo && <DemoAccounts logins={demo} next={nextPath} />}
        </div>
      </div>
    </main>
  );
}
