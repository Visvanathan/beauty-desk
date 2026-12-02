import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { formatDay, isoDate } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { branchScope, requireStaff } from "@/modules/team/access";
import { qrSvg } from "@/modules/crm/poster-qr";
import { currentIdCard } from "@/modules/students/service";
import { Wordmark } from "@/components/wordmark";

export const metadata: Metadata = { title: "ID card", robots: { index: false } };

/**
 * Student ID card (docs/QR-LOGIN.md § 10): credit-card size (85.6 × 54 mm), front and back, ready to
 * print on card stock or PVC. Opens in its own tab; use the browser's Print → Save as PDF.
 */
export default async function IdCardPage({ params }: PageProps<"/admin/print/id-card/[id]">) {
  const me = await requireStaff("students.view");
  const id = Number((await params).id);
  const scope = branchScope(me);
  const s = Number.isInteger(id)
    ? await db.student.findFirst({
        where: { id, ...(scope && { branchId: { in: scope } }) },
        include: {
          branch: true,
          enrolments: { where: { status: { in: ["ACTIVE", "ON_HOLD"] } }, orderBy: { createdAt: "desc" }, include: { course: { select: { name: true } }, batch: { select: { name: true } } } },
        },
      })
    : null;
  if (!s) notFound();
  const [settings, card] = await Promise.all([getSettings(), currentIdCard(s.id)]);
  if (!card) {
    return (
      <main className="grid min-h-screen place-items-center bg-gray-100 p-8 text-center">
        <div>
          <p className="text-lg font-semibold text-gray-950">{s.name} has no ID card yet.</p>
          <Link href={`/admin/students/${s.id}?tab=access`} className="mt-3 inline-block font-semibold text-primary-600 hover:underline">Issue one on the student&apos;s profile</Link>
        </div>
      </main>
    );
  }
  const svg = await qrSvg(card.url);
  const course = s.enrolments[0];
  const phone = s.branch.phone ?? settings.mobile;

  return (
    <>
      <style>{`
        @page { size: A4; margin: 15mm; }
        @media print { .no-print { display: none !important; } body { background: #fff !important; } }
        .card { width: 85.6mm; height: 54mm; border-radius: 3.2mm; overflow: hidden; box-shadow: 0 0 0 0.2mm #d1d5db; break-inside: avoid; }
        .qr svg { width: 100%; height: 100%; display: block; }
      `}</style>
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-center gap-3 bg-gray-900 px-4 py-3 text-sm text-white">
        <span className="font-semibold">ID card · {s.name}</span>
        <span className="text-gray-400">Front and back, actual size. Press Ctrl + P (Save as PDF), scale 100%.</span>
      </div>
      <main className="flex min-h-screen flex-wrap items-start justify-center gap-[6mm] bg-gray-100 p-8 print:bg-white print:p-0" style={{ fontFamily: "var(--font-store)" }}>
        {/* front */}
        <div className="card flex flex-col bg-white text-gray-900">
          <div className="flex h-[11mm] items-center justify-between bg-primary-600 px-[3.5mm] text-white">
            <div className="origin-left scale-[0.62] brightness-0 invert">
              <Wordmark name={settings.academy_name} logo={settings.logo} caption="" />
            </div>
            <span className="text-[5.5pt] font-bold tracking-[0.18em]">STUDENT</span>
          </div>
          <div className="flex flex-1 gap-[3mm] p-[3mm]">
            {s.photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/admin/students/${s.id}/file?photo`} alt="" className="h-[30mm] w-[23mm] shrink-0 rounded-[1.5mm] object-cover ring-1 ring-gray-200" />
            ) : (
              <div className="grid h-[30mm] w-[23mm] shrink-0 place-items-center rounded-[1.5mm] bg-gray-100 text-[6pt] text-gray-400">Photo</div>
            )}
            <div className="min-w-0 flex-1 leading-tight">
              <p className="text-[10pt] font-bold text-gray-950">{s.name}</p>
              <p className="mt-[1mm] font-mono text-[8pt] font-semibold text-primary-700">{s.admissionNo}</p>
              {course && (
                <>
                  <p className="mt-[2mm] text-[6pt] uppercase tracking-wider text-gray-500">Course</p>
                  <p className="text-[7.5pt] font-medium">{course.course.name}</p>
                  {course.batch && <p className="text-[6.5pt] text-gray-600">{course.batch.name}</p>}
                </>
              )}
              {card.row.validUntil && (
                <p className="mt-[2mm] text-[6.5pt] text-gray-600">Valid until <span className="font-semibold text-gray-900">{formatDay(isoDate(card.row.validUntil), { year: true })}</span></p>
              )}
            </div>
          </div>
        </div>

        {/* back */}
        <div className="card flex items-center gap-[4mm] bg-white p-[4mm] text-gray-800">
          <div className="qr size-[38mm] shrink-0" dangerouslySetInnerHTML={{ __html: svg }} />
          <div className="min-w-0 text-[6.5pt] leading-snug">
            <p className="text-[7.5pt] font-bold text-gray-950">{settings.academy_name}</p>
            <p className="mt-[1mm]">{s.branch.name}</p>
            {(s.branch.address ?? settings.address) && <p className="mt-[1mm] text-gray-600">{s.branch.address ?? settings.address}</p>}
            {phone && <p className="mt-[1mm] font-semibold">{phone}</p>}
            <p className="mt-[2.5mm] text-[5.5pt] text-gray-500">This card identifies the student. If found, please return it to the academy.</p>
          </div>
        </div>
      </main>
    </>
  );
}
