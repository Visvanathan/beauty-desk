import type { ReactNode } from "react";
import { CertificateSheet } from "./certificate-sheet";
import type { FieldKey, TemplateField } from "@/modules/certificates/rules";

/** A certificate laid out on an A4 sheet for printing (Ctrl + P → Save as PDF), with a toolbar that doesn't print. */
export function CertificatePrint({
  toolbar,
  background,
  orientation,
  fields,
  values,
  revoked,
}: {
  toolbar: ReactNode;
  background: string | null;
  orientation: "LANDSCAPE" | "PORTRAIT";
  fields: TemplateField[];
  values: Partial<Record<FieldKey, string>>;
  revoked?: boolean;
}) {
  const landscape = orientation === "LANDSCAPE";
  return (
    <>
      <style>{`
        @page { size: A4 ${landscape ? "landscape" : "portrait"}; margin: 0; }
        @media print { .no-print { display: none !important; } body { background: #fff !important; } .sheet { box-shadow: none !important; margin: 0 !important; } }
        * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      `}</style>
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-center gap-3 bg-gray-900 px-4 py-3 text-sm text-white">{toolbar}</div>
      <main className="min-h-screen bg-gray-200 py-8 print:bg-white print:py-0">
        <div className="sheet relative mx-auto bg-white shadow-xl" style={{ width: landscape ? "297mm" : "210mm", maxWidth: "100%" }}>
          <CertificateSheet background={background} orientation={orientation} fields={fields} values={values} />
          {revoked && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center" aria-hidden>
              <span className="-rotate-12 rounded-lg border-8 border-red-600/50 px-8 text-[56pt] font-black tracking-widest text-red-600/50">REVOKED</span>
            </div>
          )}
        </div>
      </main>
    </>
  );
}
