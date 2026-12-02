import { CheckIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { getSettings } from "@/modules/settings/service";
import { EVENT_TYPES, TIMINGS } from "@/modules/crm/labels";
import { enquiryOtpOn } from "@/modules/otp/service";
import { BrandStyle } from "@/components/brand-style";
import { PublicHeader, PublicFooter } from "@/components/public-site";
import { EnquiryForm } from "./enquiry-form";

type SearchParams = Record<string, string | string[] | undefined>;

/** Public enquiry page, shared by /enquiry and /enquiry/bridal. */
export async function EnquiryPage({
  searchParams,
  landing,
  bridal,
}: {
  searchParams: SearchParams;
  landing: string;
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
  const courseId = courses.some((c) => c.id === courseParam) ? courseParam : null;

  const perks = bridal
    ? ["Free consultation and quote", "Trial session before the day", "Hair, draping and touch-ups"]
    : ["A free demo class at the studio", "Fees, instalments and batch dates", "Honest advice on where to start"];

  return (
    <main className="min-h-screen bg-surface text-ink" style={{ fontFamily: "var(--font-store, inherit)" }}>
      <BrandStyle settings={settings} />
      <PublicHeader settings={settings} />
      <div className="mx-auto grid max-w-6xl gap-12 px-5 py-14 lg:grid-cols-[1fr_480px] lg:py-20">
        <div className="lg:pt-6">
          <p className="inline-flex items-center gap-3 text-xs font-bold uppercase tracking-[.22em] text-primary"><span className="h-px w-8 bg-primary" />{bridal ? "Bridal & events" : "Free demo class"}</p>
          <h1 className="mt-5 font-serif text-5xl font-semibold leading-[1.02] tracking-tight text-secondary sm:text-6xl">{bridal ? "Tell us about your big day." : settings.enquiry_form_title}</h1>
          <p className="mt-6 max-w-lg text-lg leading-8 text-muted">{bridal ? "Share your date and what you have in mind. We'll call you with packages, a quote and a trial date." : settings.enquiry_form_intro}</p>
          <p className="mt-10 text-sm font-semibold text-secondary">What you&apos;ll get</p>
          <ul className="mt-4 space-y-3">
            {perks.map((p) => (
              <li key={p} className="flex items-center gap-3 text-[15px] text-secondary">
                <span className="grid size-7 place-items-center rounded-full bg-accent text-primary"><CheckIcon className="size-4" /></span>{p}
              </li>
            ))}
          </ul>
          {settings.mobile && <p className="mt-10 text-sm text-muted">Prefer to talk? Call <a className="font-semibold text-primary" href={`tel:${settings.mobile.replace(/[^\d+]/g, "")}`}>{settings.mobile}</a></p>}
        </div>
        <div className="rounded-[2rem] border border-line bg-card p-6 shadow-soft sm:p-9">
          <div>
            <EnquiryForm
              courses={courses}
              branches={branches}
              timings={settings.enquiry_ask_timing ? TIMINGS : null}
              defaultCourseId={courseId}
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
      </div>
      <PublicFooter settings={settings} />
    </main>
  );
}
