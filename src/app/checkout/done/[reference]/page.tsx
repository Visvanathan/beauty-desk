import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowPathIcon, CheckCircleIcon, XCircleIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatINR } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { btn, btnOutline, PublicShell } from "@/components/public-site";

export const metadata: Metadata = { title: "Thank you", robots: { index: false, follow: false } };

/** The thank-you page after an online purchase (docs/modules/02-online-learning.md § 3, step 5). */
export default async function OrderDonePage({ params, searchParams }: PageProps<"/checkout/done/[reference]">) {
  const { reference } = await params;
  const sp = await searchParams;
  const [order, settings] = await Promise.all([
    db.onlineOrder.findUnique({ where: { reference }, include: { course: { select: { name: true, slug: true } }, bundle: { select: { name: true, slug: true } }, invoice: { select: { number: true } } } }),
    getSettings(),
  ]);
  if (!order) notFound();
  const first = order.name.split(" ")[0];
  const title = order.bundle?.name ?? order.course.name;
  const gift = Boolean(order.giftFromPhone);
  const paid = order.status === "PAID";
  const failed = sp.payment === "failed" || order.status === "CANCELLED";

  return (
    <PublicShell settings={settings} cta={false}>
      <section className="mx-auto max-w-2xl px-5 py-20 text-center">
        {paid ? (
          <>
            <CheckCircleIcon className="mx-auto size-16 text-green-600" />
            {gift ? (
              <>
                <h1 className="mt-6 font-serif text-5xl font-semibold text-secondary">Your gift is on its way</h1>
                <p className="mt-4 text-lg leading-8 text-muted">
                  {first} can open {title} in the student portal by signing in with {order.phone.replace(/^\+91/, "")}. {Number(order.total) > 0 ? `We received ${formatINR(order.total)}.` : ""}
                  {order.email ? " We've emailed them the link." : " Let them know to sign in with their phone number."}
                </p>
              </>
            ) : (
              <>
                <h1 className="mt-6 font-serif text-5xl font-semibold text-secondary">You&apos;re in, {first}!</h1>
                <p className="mt-4 text-lg leading-8 text-muted">
                  {title} is ready in your student portal. {Number(order.total) > 0 ? `We received ${formatINR(order.total)}.` : ""} Sign in any time with {order.phone.replace(/^\+91/, "")}.
                </p>
              </>
            )}
            <div className="mt-10 flex flex-wrap justify-center gap-3">
              {!gift && <a href={`/checkout/done/${order.reference}/start`} className={btn}>Start learning</a>}
              {order.invoice && !gift && <Link href={`/portal/learn/invoice/${order.reference}`} className={btnOutline}>Invoice {order.invoice.number}</Link>}
            </div>
          </>
        ) : failed ? (
          <>
            <XCircleIcon className="mx-auto size-16 text-red-600" />
            <h1 className="mt-6 font-serif text-5xl font-semibold text-secondary">Payment not completed</h1>
            <p className="mt-4 text-lg leading-8 text-muted">No money was taken for this order. You can try again, or message us on WhatsApp and we&apos;ll help.</p>
            <div className="mt-10 flex flex-wrap justify-center gap-3">
              <Link href={order.bundle ? `/checkout/bundle/${order.bundle.slug}` : `/checkout/${order.course.slug}`} className={btn}>Try again</Link>
              {settings.whatsapp && <a href={`https://wa.me/${settings.whatsapp}`} className={btnOutline}>WhatsApp us</a>}
            </div>
          </>
        ) : (
          <>
            <ArrowPathIcon className="mx-auto size-16 animate-spin text-primary [animation-duration:3s]" />
            <h1 className="mt-6 font-serif text-5xl font-semibold text-secondary">Confirming your payment…</h1>
            <p className="mt-4 text-lg leading-8 text-muted">This usually takes a few seconds. Refresh this page in a moment. If money left your account, your course will appear once Razorpay confirms it.</p>
            <div className="mt-10"><Link href={`/checkout/done/${order.reference}`} className={btn}>Refresh</Link></div>
          </>
        )}
      </section>
    </PublicShell>
  );
}
