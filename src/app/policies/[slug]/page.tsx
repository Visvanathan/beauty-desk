import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicSite } from "@/components/public-site";
import { getSettings } from "@/modules/settings/service";

const policies = {
  privacy: { title: "Privacy notice", eyebrow: "YOUR INFORMATION", intro: "How information shared with the academy is used.", sections: [["Information you share", "When you submit an enquiry or use academy services, we may collect details such as your name, phone number, email address, course interests and messages."], ["How we use it", "We use these details to respond to your request, provide the services you ask for and maintain our academy records. We do not sell personal information."], ["Your choices", "To ask about the information we hold or request a correction or deletion, contact the academy using the details on our Contact page. Some records may need to be retained where required for business or legal purposes."]] },
  terms: { title: "Terms of use", eyebrow: "USING THIS WEBSITE", intro: "A few basics for using the academy website.", sections: [["Website information", "Course descriptions and availability are provided for general guidance and may change. Please confirm fees, schedules and enrolment terms with admissions before making a decision."], ["Respectful use", "Please use this website lawfully and do not interfere with its operation, submit false information or attempt to access accounts or data that are not yours."], ["Questions", "The terms for a specific course or service will be shared by the academy before enrolment or booking. Contact us if anything needs clarification."]] },
  refunds: { title: "Refund information", eyebrow: "FEES & CANCELLATIONS", intro: "Please check the terms for your course or service before making a payment.", sections: [["Before you enrol", "Refund eligibility, cancellation timelines and any non-refundable charges depend on the programme or service. Ask admissions for the written terms that apply to your enrolment before paying."], ["Requesting help", "For a payment or refund query, contact the academy with your name, payment date and receipt or transaction reference. We’ll review it and explain the next steps."], ["Service bookings", "For parlour or event bookings, confirm the cancellation and rescheduling terms with the team at the time of booking."]] },
  "data-deletion": { title: "Data requests", eyebrow: "YOUR DATA", intro: "Contact us to request access, a correction or deletion of personal information.", sections: [["How to request", "Email the academy and include the phone number or email address associated with your enquiry or account. Do not send passwords or one-time codes."], ["What happens next", "We may ask for information to verify your request. We will respond as soon as reasonably possible and explain if any records must be retained for legitimate business or legal reasons."]] },
} as const;

type Slug = keyof typeof policies;
export async function generateStaticParams() { return Object.keys(policies).map((slug) => ({ slug })); }
export async function generateMetadata({ params }: PageProps<"/policies/[slug]">): Promise<Metadata> { const { slug } = await params; return slug in policies ? { title: policies[slug as Slug].title } : { title: "Policy not found" }; }
export default async function PolicyPage({ params }: PageProps<"/policies/[slug]">) {
  const { slug } = await params;
  if (!(slug in policies)) notFound();
  const s = await getSettings();
  const policy = policies[slug as Slug];
  return (
    <PublicSite settings={s} eyebrow={policy.eyebrow} title={policy.title} intro={policy.intro}>
      <article className="max-w-3xl rounded-[2rem] border border-line bg-card p-8 sm:p-12">
        {policy.sections.map(([title, body], i) => (
          <section key={title} className={i ? "mt-10 border-t border-line pt-10" : ""}>
            <h2 className="font-serif text-2xl font-semibold text-secondary">{title}</h2>
            <p className="mt-3 text-[15px] leading-7 text-muted">{body}</p>
          </section>
        ))}
        <p className="mt-10 border-t border-line pt-8 text-sm text-muted">Questions? Write to <a className="font-semibold text-primary" href={`mailto:${s.email}`}>{s.email}</a>.</p>
      </article>
    </PublicSite>
  );
}
