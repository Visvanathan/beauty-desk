import type { Metadata } from "next";
import Link from "next/link";
import { forbidden, notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireStaff } from "@/modules/team/access";
import { canAssign } from "@/modules/crm/service";
import { posterUrl, qrSvg } from "@/modules/crm/poster-qr";
import { getSettings } from "@/modules/settings/service";
import { Wordmark } from "@/components/wordmark";

export const metadata: Metadata = { title: "Print poster", robots: { index: false } };

const SIZES = {
  a4: { label: "A4", page: "A4", width: "210mm", height: "297mm", qr: "120mm", title: "34pt" },
  a5: { label: "A5", page: "A5", width: "148mm", height: "210mm", qr: "85mm", title: "24pt" },
  standee: { label: "Standee (2×5 ft)", page: "610mm 1524mm", width: "610mm", height: "1524mm", qr: "380mm", title: "96pt" },
} as const;

/**
 * Print-ready poster: the academy's branding, a headline and the QR to /e/<slug>.
 * Opens in its own tab without the admin shell; use the browser's Print → Save as PDF.
 */
export default async function PrintPosterPage({ params, searchParams }: PageProps<"/admin/print/poster/[id]">) {
  const me = await requireStaff("enquiries.view");
  if (!canAssign(me)) forbidden();
  const id = Number((await params).id);
  const sp = await searchParams;
  const size = SIZES[(typeof sp.size === "string" && sp.size in SIZES ? sp.size : "a4") as keyof typeof SIZES];
  const poster = Number.isInteger(id) ? await db.enquiryPoster.findUnique({ where: { id }, include: { course: { select: { name: true } } } }) : null;
  if (!poster) notFound();
  const [settings, url] = await Promise.all([getSettings(), posterUrl(poster.slug)]);
  const svg = await qrSvg(url);
  const headline = poster.headline || (poster.course ? `Learn ${poster.course.name}` : "Start your beauty career");

  return (
    <>
      
      <style>{`
        @page { size: ${size.page}; margin: 0; }
        @media print { .no-print { display: none !important; } body { background: #fff !important; } .sheet { box-shadow: none !important; margin: 0 !important; } }
        .qr svg { width: 100%; height: 100%; display: block; }
      `}</style>
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-center gap-3 bg-gray-900 px-4 py-3 text-sm text-white">
        <span className="font-semibold">{poster.name}</span>
        <span className="text-gray-400">Size:</span>
        {Object.entries(SIZES).map(([k, s]) => (
          <Link key={k} href={`?size=${k}`} className={s === size ? "rounded-md bg-white px-2 py-1 font-semibold text-gray-900" : "rounded-md px-2 py-1 hover:bg-white/10"}>
            {s.label}
          </Link>
        ))}
        <span className="text-gray-400">Then press Ctrl + P (Save as PDF).</span>
      </div>
      <main className="min-h-screen bg-gray-200 py-8 print:bg-white print:py-0" style={{ fontFamily: "var(--font-store)" }}>
        <div
          className="sheet mx-auto flex flex-col items-center justify-between bg-white text-center shadow-xl"
          style={{ width: size.width, height: size.height, padding: `calc(${size.width} * 0.08)`, zoom: size === SIZES.standee ? 0.35 : 1 }}
        >
          <div className="flex w-full flex-col items-center" style={{ gap: `calc(${size.width} * 0.03)` }}>
            <div style={{ transform: `scale(${size === SIZES.a5 ? 1 : size === SIZES.a4 ? 1.4 : 4})`, transformOrigin: "top center", marginBottom: size === SIZES.standee ? "160px" : size === SIZES.a4 ? "16px" : 0 }}>
              <Wordmark name={settings.academy_name} logo={settings.logo} caption="" size="lg" />
            </div>
            <h1 className="font-bold leading-tight text-gray-950" style={{ fontSize: size.title }}>{headline}</h1>
            <p className="text-gray-600" style={{ fontSize: `calc(${size.title} * 0.45)` }}>Scan for fees, batch dates and a free demo class</p>
          </div>
          <div className="qr rounded-2xl p-[3%] ring-4 ring-primary-600" style={{ width: size.qr, height: size.qr }} dangerouslySetInnerHTML={{ __html: svg }} />
          <div className="text-gray-700" style={{ fontSize: `calc(${size.title} * 0.4)` }}>
            <p className="font-mono">{url.replace(/^https?:\/\//, "")}</p>
            <p className="mt-2 font-semibold text-gray-950">
              {[settings.mobile, settings.hours].filter(Boolean).join(" · ")}
            </p>
            {settings.address && <p className="mt-1">{settings.address}</p>}
          </div>
        </div>
      </main>
    </>
  );
}
