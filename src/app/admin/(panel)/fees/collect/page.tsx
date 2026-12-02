import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BanknotesIcon, MagnifyingGlassIcon, PrinterIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { hashToken } from "@/lib/auth/tokens";
import { like } from "@/lib/search";
import { todayIso } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { branchScope, can, requireStaff } from "@/modules/team/access";
import { formatPhone, normalisePhone } from "@/modules/crm/rules";
import { STUDENT_STATUSES } from "@/modules/admissions/rules";
import { creditBalance, studentFees } from "@/modules/fees/service";
import { DESK_MODES, type PaymentModeKey } from "@/modules/fees/rules";
import { razorpayConfigured } from "@/modules/payments/razorpay";
import { Alert, Badge, ButtonLink, Card, PageHeader } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { FeesPanel, openInstalmentOptions } from "@/components/fees/fees-panel";
import { PaymentForm, PaymentLinkAction } from "@/components/fees/fee-actions";
import { feesNav } from "../nav";

export const metadata: Metadata = { title: "Collect fee" };

/** The ID card code inside a scanned value: the whole /q/I… link (a USB scanner types it) or just the code. */
function cardCode(q: string): string | null {
  const m = /(?:\/q\/)?(I[A-Za-z0-9_-]{22})\b/.exec(q.trim());
  return m ? m[1] : null;
}

/** Collect fee (docs § 8 Fee screens): find the student (search or scan the ID card), see dues, take payment, print the receipt. */
export default async function CollectFeePage({ searchParams }: PageProps<"/admin/fees/collect">) {
  const me = await requireStaff("fees.view");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 120) : "";
  const scope = branchScope(me);
  const settings = await getSettings();
  const tz = settings.timezone;

  // a scanned ID card goes straight to the student
  const code = q ? cardCode(q) : null;
  if (code) {
    const card = await db.idCard.findUnique({ where: { codeHash: hashToken(code) }, select: { studentId: true, revokedAt: true, student: { select: { branchId: true } } } });
    if (card && !card.revokedAt && (!scope || scope.includes(card.student.branchId))) redirect(`/admin/fees/collect?student=${card.studentId}`);
  }

  const studentId = Number(sp.student) || null;
  const student = studentId ? await db.student.findFirst({ where: { id: studentId, ...(scope && { branchId: { in: scope } }) }, include: { branch: { select: { name: true } } } }) : null;
  const phone = normalisePhone(q);
  const results =
    q && !student
      ? await db.student.findMany({
          where: { archivedAt: null, ...(scope && { branchId: { in: scope } }), OR: [{ name: like(q) }, { admissionNo: like(q) }, ...(phone ? [{ phone }] : [])] },
          orderBy: { name: "asc" },
          take: 20,
          include: { enrolments: { where: { status: { in: ["ACTIVE", "ON_HOLD"] } }, select: { course: { select: { name: true } } } } },
        })
      : [];
  const receiptId = Number(sp.receipt) || null;
  const receipt = receiptId && student ? await db.receipt.findFirst({ where: { id: receiptId, studentId: student.id } }) : null;
  const canCollect = can(me, "fees.edit");

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Fees" }, { label: "Collect fee" }]} title="Collect fee" description="Search for the student or scan their ID card, then take the payment. The receipt is numbered and ready to print." />
      <ClusterLayout items={await feesNav(me)}>
        <Card>
          <form className="flex flex-wrap gap-3" role="search">
            <label className="flex min-w-64 flex-1 items-center gap-2 rounded-lg bg-white px-3 py-2 shadow-sm ring-1 ring-gray-950/10 focus-within:ring-2 focus-within:ring-primary-600">
              <MagnifyingGlassIcon className="size-5 text-gray-400" aria-hidden />
              <input name="q" defaultValue={student ? "" : q} autoFocus={!student} placeholder="Name, phone, admission no., or scan the ID card" aria-label="Find a student" className="w-full border-0 bg-transparent p-0 text-sm placeholder:text-gray-400 focus:ring-0 focus:outline-none" />
            </label>
            <button className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-primary-700">Find</button>
          </form>
          {code && !student && <p className="mt-3 text-sm text-red-600">That ID card isn&apos;t valid (reissued, or another branch).</p>}
          {q && !code && !student && (
            <ul className="mt-4 divide-y divide-gray-950/5">
              {results.map((r) => (
                <li key={r.id}>
                  <Link href={`/admin/fees/collect?student=${r.id}`} className="flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-gray-50">
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-gray-950">{r.name} <span className="font-normal text-gray-500">· {r.admissionNo}</span></span>
                      <span className="block truncate text-xs text-gray-500">{formatPhone(r.phone)} · {r.enrolments.map((e) => e.course.name).join(", ") || "no active course"}</span>
                    </span>
                    <Badge tone={STUDENT_STATUSES[r.status].tone}>{STUDENT_STATUSES[r.status].label}</Badge>
                  </Link>
                </li>
              ))}
              {!results.length && <li className="py-3 text-sm text-gray-500">No student matches “{q}”.</li>}
            </ul>
          )}
        </Card>

        {student && <Selected />}
      </ClusterLayout>
    </>
  );

  async function Selected() {
    const s = student!;
    const [{ summary, today }, credit, options] = await Promise.all([studentFees(s.id, tz), creditBalance(db, s.id), openInstalmentOptions(s.id, todayIso(tz))]);
    const modes = ((settings.payment_modes?.length ? settings.payment_modes : DESK_MODES) as PaymentModeKey[]).filter((m) => DESK_MODES.includes(m));
    const suggested = summary.dueNow > 0 ? summary.dueNow : (options[0]?.balance ?? 0);
    return (
      <>
        {receipt && (
          <Alert tone="green">
            Payment saved. Receipt <span className="font-semibold">{receipt.number}</span> for {formatINR(receipt.amount)}.{" "}
            <Link href={`/admin/print/receipt/${receipt.id}`} target="_blank" className="font-semibold underline">Print the receipt</Link>
          </Alert>
        )}
        <Card
          title={s.name}
          description={`${s.admissionNo} · ${formatPhone(s.phone)} · ${s.branch.name}`}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={STUDENT_STATUSES[s.status].tone}>{STUDENT_STATUSES[s.status].label}</Badge>
              <ButtonLink href={`/admin/students/${s.id}?tab=fees`} variant="secondary">Profile</ButtonLink>
              {receipt && <ButtonLink href={`/admin/print/receipt/${receipt.id}`} target="_blank" variant="secondary" icon={PrinterIcon}>Receipt</ButtonLink>}
            </div>
          }
        >
          <dl className="mb-6 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
            {[
              ["Total fees", formatINR(summary.total)],
              ["Paid", formatINR(summary.paid)],
              ["Balance", formatINR(summary.balance)],
              ["Overdue", formatINR(summary.overdue)],
            ].map(([k, v]) => (
              <div key={k} className="rounded-lg bg-gray-50 px-3 py-2">
                <dt className="text-xs text-gray-500">{k}</dt>
                <dd className={k === "Overdue" && summary.overdue > 0 ? "font-semibold text-red-600" : "font-semibold text-gray-950"}>{v}</dd>
              </div>
            ))}
          </dl>
          {canCollect ? (
            <>
              {s.status === "DROPPED" && <div className="mb-4"><Alert tone="amber">This student is dropped. Their unpaid instalments were cancelled; a payment now becomes credit.</Alert></div>}
              <PaymentForm studentId={s.id} instalments={options} modes={modes} credit={credit} suggested={suggested} today={today} back="collect" />
              <div className="mt-4 border-t border-gray-200 pt-4">
                <PaymentLinkAction studentId={s.id} instalments={options} suggested={suggested} configured={razorpayConfigured()} />
              </div>
            </>
          ) : (
            <p className="flex items-center gap-2 text-sm text-gray-500"><BanknotesIcon className="size-5" /> Your role can see fees but not collect them.</p>
          )}
        </Card>
        <FeesPanel studentId={s.id} studentName={s.name} phone={s.phone} tz={tz} canVoid={can(me, "fees.delete")} canEdit={canCollect} />
      </>
    );
  }
}
