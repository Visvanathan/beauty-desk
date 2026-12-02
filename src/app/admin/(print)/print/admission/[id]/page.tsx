import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { formatDay, formatTime, isoDate, WEEKDAYS_SHORT, zonedIsoDate } from "@/lib/dates";
import { formatINR, toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { branchScope, requireStaff } from "@/modules/team/access";
import { formatPhone } from "@/modules/crm/rules";
import { qrSvg } from "@/modules/crm/poster-qr";
import { KIT_MODES, partDueDate, type FeeSnapshot } from "@/modules/admissions/rules";
import { currentWelcome } from "@/modules/students/service";
import { maskedIdProof, phoneEnding } from "@/modules/students/rules";
import { Wordmark } from "@/components/wordmark";

export const metadata: Metadata = { title: "Admission slip", robots: { index: false } };

/**
 * The admission slip (docs/modules/01-academy-management.md § 5 At the end): one A4 page with the
 * student, course, batch, timetable, fee plan with due dates, kit and the welcome QR.
 * Opens in its own tab; use the browser's Print → Save as PDF.
 */
export default async function AdmissionSlipPage({ params, searchParams }: PageProps<"/admin/print/admission/[id]">) {
  const me = await requireStaff("students.view");
  const id = Number((await params).id);
  const size = (await searchParams).size === "a5" ? "a5" : "a4";
  const scope = branchScope(me);
  const a = Number.isInteger(id)
    ? await db.admission.findFirst({
        where: { id, ...(scope && { student: { branchId: { in: scope } } }) },
        include: {
          student: { include: { branch: true } },
          enrolment: { include: { feePlan: { include: { instalments: { orderBy: { sequence: "asc" } } } }, course: { select: { name: true } }, batch: { include: { slots: { orderBy: [{ weekday: "asc" }, { startTime: "asc" }] }, classroom: { select: { name: true } } } } } },
          counsellor: { select: { name: true } },
        },
      })
    : null;
  if (!a) notFound();
  const settings = await getSettings();
  const tz = settings.timezone;
  const s = a.student;
  const e = a.enrolment;
  const f = e.feeSnapshot as unknown as FeeSnapshot;
  const admitted = zonedIsoDate(a.createdAt, tz);
  const start = e.startDate ? isoDate(e.startDate) : null;
  const welcome = await currentWelcome(s.id);
  const svg = welcome?.url ? await qrSvg(welcome.url) : null;
  const branch = s.branch;
  const w = size === "a4" ? "210mm" : "148mm";
  const h = size === "a4" ? "297mm" : "210mm";

  const row = (label: string, value: React.ReactNode) =>
    value ? (
      <div className="flex justify-between gap-4 py-1">
        <dt className="text-gray-500">{label}</dt>
        <dd className="text-right font-medium text-gray-950">{value}</dd>
      </div>
    ) : null;

  return (
    <>
      <style>{`
        @page { size: ${size.toUpperCase()}; margin: 0; }
        @media print { .no-print { display: none !important; } body { background: #fff !important; } .sheet { box-shadow: none !important; margin: 0 !important; } }
        .qr svg { width: 100%; height: 100%; display: block; }
      `}</style>
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-center gap-3 bg-gray-900 px-4 py-3 text-sm text-white">
        <span className="font-semibold">Admission slip · {s.name}</span>
        <a href="?size=a4" className={size === "a4" ? "rounded-md bg-white px-2 py-1 font-semibold text-gray-900" : "rounded-md px-2 py-1 hover:bg-white/10"}>A4</a>
        <a href="?size=a5" className={size === "a5" ? "rounded-md bg-white px-2 py-1 font-semibold text-gray-900" : "rounded-md px-2 py-1 hover:bg-white/10"}>A5</a>
        <span className="text-gray-400">Then press Ctrl + P (Save as PDF).</span>
      </div>
      <main className="min-h-screen bg-gray-200 py-8 print:bg-white print:py-0" style={{ fontFamily: "var(--font-store)" }}>
        <div className="sheet mx-auto flex flex-col bg-white text-gray-800 shadow-xl" style={{ width: w, minHeight: h, padding: size === "a4" ? "14mm" : "9mm", fontSize: size === "a4" ? "10.5pt" : "8.5pt" }}>
          <header className="flex items-start justify-between gap-6 border-b-2 border-primary-600 pb-4">
            <div>
              <Wordmark name={settings.academy_name} logo={settings.logo} caption="" />
              <p className="mt-2 text-gray-500">{[branch.address ?? settings.address, branch.phone ?? settings.mobile].filter(Boolean).join(" · ")}</p>
            </div>
            <div className="text-right">
              <p className="text-xs font-bold tracking-widest text-primary-700">ADMISSION SLIP</p>
              <p className="mt-1 text-lg font-bold text-gray-950">{s.admissionNo}</p>
              <p className="text-gray-500">{formatDay(admitted, { year: true })}</p>
            </div>
          </header>

          <div className="mt-5 grid grid-cols-[1fr_auto] gap-6">
            <section>
              <h2 className="mb-1 text-xs font-bold tracking-wider text-gray-500">STUDENT</h2>
              <dl>
                {row("Name", s.name)}
                {row("Phone", formatPhone(s.phone))}
                {row("Email", s.email)}
                {row("Date of birth", s.dob ? formatDay(isoDate(s.dob), { year: true }) : null)}
                {row("Address", [s.address, s.city, s.state, s.pincode].filter(Boolean).join(", "))}
                {row("ID proof", maskedIdProof(s.idProofType, s.idProofLast4))}
                {row("Guardian", s.guardianName ? `${s.guardianName}${s.guardianRelation ? ` (${s.guardianRelation})` : ""} ${formatPhone(s.guardianPhone)}` : null)}
              </dl>
            </section>
            <section className="w-[42mm] text-center">
              {svg ? (
                <>
                  <div className="qr mx-auto size-[38mm] rounded-lg p-1 ring-2 ring-primary-600" dangerouslySetInnerHTML={{ __html: svg }} />
                  <p className="mt-2 font-semibold text-gray-950">Scan to open your student account</p>
                  <p className="mt-1 text-xs text-gray-500">Confirm the code sent to your phone ending {phoneEnding(s.phone)}. Valid until {welcome?.row.expiresAt ? formatDay(zonedIsoDate(welcome.row.expiresAt, tz)) : "—"}.</p>
                </>
              ) : (
                <p className="rounded-lg bg-gray-50 p-3 text-xs text-gray-600">
                  {welcome?.state === "used" ? "Student account already open. Sign in at the portal with your phone number." : "Sign in to the student portal with your phone number. Ask the desk for a welcome QR."}
                </p>
              )}
            </section>
          </div>

          <section className="mt-5">
            <h2 className="mb-1 text-xs font-bold tracking-wider text-gray-500">COURSE</h2>
            <dl className="grid grid-cols-2 gap-x-8">
              {row("Course", e.course.name)}
              {row("Mode", e.mode === "OFFLINE" ? "Classroom" : e.mode === "ONLINE" ? "Online" : "Hybrid")}
              {row("Batch", e.batch?.name ?? "To be confirmed")}
              {row("Starts", start ? formatDay(start, { year: true, weekday: true }) : "To be confirmed")}
              {row("Room", e.batch?.classroom?.name)}
              {row("Kit", KIT_MODES[e.kitMode])}
              {row("Counsellor", a.counsellor?.name)}
            </dl>
            {e.batch?.slots.length ? (
              <p className="mt-2 rounded-lg bg-gray-50 px-3 py-2">
                <span className="text-gray-500">Timetable: </span>
                {e.batch.slots.map((x) => `${WEEKDAYS_SHORT[x.weekday]} ${formatTime(x.startTime)}–${formatTime(x.endTime)}`).join(" · ")}
              </p>
            ) : null}
          </section>

          <section className="mt-5">
            <h2 className="mb-1 text-xs font-bold tracking-wider text-gray-500">FEES · {f.plan.toUpperCase()}</h2>
            <table className="w-full text-left">
              <tbody className="divide-y divide-gray-100">
                {[
                  ["Course fee", f.courseFee],
                  ["Kit", f.kitFee],
                  ["Registration", f.registrationFee],
                  ["Full-payment discount", -f.planDiscount],
                  [`Discount${f.discountReason ? ` (${f.discountReason})` : ""}`, -f.discount],
                  ...(f.gst > 0 ? [[`GST ${f.gstRate}%${f.gstInclusive ? " (included)" : ""}`, f.gst] as [string, number]] : []),
                ]
                  .filter(([, v]) => v)
                  .map(([k, v]) => (
                    <tr key={k as string}>
                      <td className="py-1 text-gray-600">{k}</td>
                      <td className="py-1 text-right">{formatINR(v as number)}</td>
                    </tr>
                  ))}
                <tr className="font-bold text-gray-950">
                  <td className="py-1.5">Total</td>
                  <td className="py-1.5 text-right">{formatINR(f.total)}</td>
                </tr>
              </tbody>
            </table>
            {e.feePlan && e.feePlan.instalments.length > 0 ? (
              <table className="mt-3 w-full text-left">
                <thead className="text-xs text-gray-500">
                  <tr>
                    <th className="py-1 font-medium">Instalment</th>
                    <th className="py-1 font-medium">Due</th>
                    <th className="py-1 text-right font-medium">Amount</th>
                    <th className="py-1 text-right font-medium">Paid</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {e.feePlan.instalments.filter((i) => i.status !== "CANCELLED").map((i) => (
                    <tr key={i.id}>
                      <td className="py-1">{i.label}</td>
                      <td className="py-1">{formatDay(isoDate(i.dueDate), { year: true })}</td>
                      <td className="py-1 text-right">{formatINR(i.amount)}</td>
                      <td className="py-1 text-right">{toNumber(i.paidAmount) > 0 ? formatINR(i.paidAmount) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : f.parts.length > 0 && (
              <table className="mt-3 w-full text-left">
                <thead className="text-xs text-gray-500">
                  <tr>
                    <th className="py-1 font-medium">Instalment</th>
                    <th className="py-1 font-medium">Due</th>
                    <th className="py-1 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {f.parts.map((p) => {
                    const due = partDueDate(p, admitted, start);
                    return (
                      <tr key={p.label}>
                        <td className="py-1">{p.label}</td>
                        <td className="py-1">{due ? formatDay(due, { year: true }) : `${p.days} days after the course starts`}</td>
                        <td className="py-1 text-right">{formatINR(p.amount)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </section>

          <footer className="mt-auto pt-8">
            <p className="text-xs text-gray-500">
              {a.consentAt ? `The student agreed to the terms and refund policy${a.termsVersion ? ` (version ${a.termsVersion})` : ""}.` : ""} Photos for marketing: {s.photoConsent ? "yes" : "no"}. WhatsApp messages: {s.whatsappConsent ? "yes" : "no"}.
            </p>
            <div className="mt-10 grid grid-cols-2 gap-16 text-center text-xs text-gray-500">
              <div className="border-t border-gray-400 pt-1">Student&apos;s signature</div>
              <div className="border-t border-gray-400 pt-1">For {settings.academy_name}</div>
            </div>
          </footer>
        </div>
      </main>
    </>
  );
}
