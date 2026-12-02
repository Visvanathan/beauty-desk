import { db } from "@/lib/db";
import { getSettings } from "@/modules/settings/service";
import { EVENT_TYPES, TIMINGS } from "@/modules/crm/labels";
import { enquiryOtpOn } from "@/modules/otp/service";
import { BrandStyle } from "@/components/brand-style";
import { PublicHeader, PublicFooter } from "@/components/public-site";
import { EnquiryForm } from "./enquiry-form";

type SearchParams = Record<string, string | string[] | undefined>;

/** Public enquiry page, shared by /enquiry and the poster pages /e/<slug>. */
export async function EnquiryPage({
  searchParams,
  landing,
  poster,
  bridal,
}: {
  searchParams: SearchParams;
  landing: string;
  poster?: { slug: string; headline: string | null; courseId: number | null; branchId: number | null };
  /** the bridal and events form */
  bridal?: boolean;
}) {
  const settings = await getSettings();
  const [courses, branches, otp] = await Promise.all([
    db.course.findMany({ where: { status: "PUBLISHED" }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    settings.feature_multi_branch
      ? db.branch.findMany({ where: { isActive: true, hasAcademy: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true, name: true } })
      : Promise.resolve([]),
    enquiryOtpOn(),
  ]);
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.slice(0, 120) : "");
  const utm = Object.fromEntries(["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"].map((k) => [k, one(searchParams[k])]).filter(([, v]) => v));
  const courseParam = Number(one(searchParams.course));
  const courseId = poster?.courseId ?? (courses.some((c) => c.id === courseParam) ? courseParam : null);

  return (
    <main className="min-h-screen bg-gray-50 px-4 py-10" style={{ fontFamily: "var(--font-store, inherit)" }}>
      <BrandStyle settings={settings} />
      <div className="-mx-4 -mt-10 mb-8 bg-white"><PublicHeader settings={settings} /></div>
      <div className="mx-auto max-w-md">
        <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-gray-950/5 sm:p-8">
          <h1 className="text-2xl font-bold tracking-tight text-gray-950">{poster?.headline || (bridal ? "Bridal & event makeup" : settings.enquiry_form_title)}</h1>
          <p className="mt-2 text-sm text-gray-600">{bridal ? "Tell us about your day. We'll call you with packages, a quote and a trial date." : settings.enquiry_form_intro}</p>
          <div className="mt-6">
            <EnquiryForm
              courses={courses}
              branches={branches}
              timings={settings.enquiry_ask_timing ? TIMINGS : null}
              defaultCourseId={courseId}
              defaultBranchId={poster?.branchId}
              poster={poster?.slug}
              utm={utm}
              landing={landing}
              thankYou={settings.enquiry_thank_you}
              whatsapp={settings.whatsapp}
              brochureUrl={settings.enquiry_brochure_url}
              academyName={settings.academy_name}
              otp={otp}
              bridal={bridal ? { eventTypes: EVENT_TYPES } : undefined}
            />
          </div>
        </div>
        <p className="mt-6 text-center text-xs text-gray-500">
          {settings.academy_name}
          {settings.mobile && ` · ${settings.mobile}`}
        </p>
      </div>
      <div className="-mx-4 mt-10"><PublicFooter settings={settings} /></div>
    </main>
  );
}
