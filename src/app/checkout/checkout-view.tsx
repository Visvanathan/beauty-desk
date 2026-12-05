import Link from "next/link";
import { ArrowLeftIcon, CheckIcon, LockClosedIcon } from "@heroicons/react/24/outline";
import { formatINR } from "@/lib/money";
import type { Settings } from "@/modules/settings/defaults";
import type { CheckoutState } from "@/modules/learning/checkout-actions";
import { BrandStyle } from "@/components/brand-style";
import { Wordmark } from "@/components/wordmark";
import { Photo } from "@/components/public-site";
import { CheckoutForm } from "./[slug]/checkout-form";

type Props = {
  settings: Settings;
  back: { href: string; label: string };
  image: string | null;
  eyebrow: string;
  title: string;
  subtitle: string;
  /** rows above the total: label, amount (and an optional struck-out MRP) */
  rows: { label: string; amount: number; mrp?: number }[];
  total: number;
  perks: string[];
  /** null = not on sale yet (shows the message instead of the form) */
  form: { action: (s: CheckoutState, fd: FormData) => Promise<CheckoutState>; needsCode: boolean; free: boolean; prefill: { name: string; phone: string; email: string; state: string } } | null;
  notReady?: React.ReactNode;
  includes?: string[];
};

/** The checkout layout shared by a course and a bundle (docs/modules/02-online-learning.md § 3). */
export function CheckoutView({ settings, back, image, eyebrow, title, subtitle, rows, total, perks, form, notReady, includes }: Props) {
  const free = form?.free ?? false;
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
        <Link href={back.href} className="inline-flex items-center gap-2 text-sm font-medium text-muted hover:text-primary"><ArrowLeftIcon className="size-4" /> {back.label}</Link>

        <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_420px]">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.22em] text-primary">{free ? "Free course" : "Checkout"}</p>
            <h1 className="mt-4 font-serif text-5xl font-semibold leading-[1.02] text-secondary sm:text-6xl">Start learning <em className="text-primary">today.</em></h1>
            <p className="mt-5 max-w-lg text-lg leading-8 text-muted">{free ? "Confirm your phone number and your lessons open in the student portal. You sign in with this number." : "Your details are used for your invoice and your student portal. You sign in with this phone number."}</p>
            <div className="mt-8 max-w-xl rounded-[2rem] border border-line bg-card p-7">
              {form ? <CheckoutForm action={form.action} needsCode={form.needsCode} total={formatINR(total)} free={form.free} prefill={form.prefill} /> : notReady}
            </div>
          </div>

          <aside className="h-fit overflow-hidden rounded-[2rem] border border-line bg-card shadow-soft lg:sticky lg:top-8">
            <Photo src={image} className="h-44" />
            <div className="p-7">
              <p className="text-xs font-bold uppercase tracking-[.18em] text-primary">{eyebrow}</p>
              <h2 className="mt-2 font-serif text-3xl font-semibold leading-tight text-secondary">{title}</h2>
              <p className="mt-1 text-sm text-muted">{subtitle}</p>
              {includes && includes.length > 0 && (
                <ul className="mt-4 space-y-1 text-sm text-secondary">{includes.map((c) => <li key={c} className="flex gap-2"><CheckIcon className="size-5 shrink-0 text-primary" />{c}</li>)}</ul>
              )}

              <dl className="mt-6 space-y-3 border-y border-line py-5 text-sm">
                {rows.map((r) => (
                  <div key={r.label} className="flex justify-between gap-4">
                    <dt className="text-muted">{r.label}</dt>
                    <dd className="font-medium">{r.mrp && r.mrp > r.amount ? <s className="mr-2 text-muted">{formatINR(r.mrp)}</s> : null}{formatINR(r.amount)}</dd>
                  </div>
                ))}
                <div className="flex justify-between gap-4 pt-2 text-lg font-semibold text-secondary"><dt>Total</dt><dd>{total > 0 ? formatINR(total) : "Free"}</dd></div>
              </dl>
              <ul className="mt-5 space-y-2 text-sm text-muted">
                {perks.map((p) => <li key={p} className="flex gap-2"><CheckIcon className="size-5 shrink-0 text-primary" />{p}</li>)}
              </ul>
              {!free && Number(settings.learning_refund_days) > 0 && <p className="mt-5 text-xs leading-5 text-muted">Refundable within {settings.learning_refund_days} days if you have completed less than {settings.learning_refund_max_percent}% of the course. <Link href="/policies/refunds" className="underline">Refund policy</Link></p>}
            </div>
          </aside>
        </div>
      </section>
    </main>
  );
}
