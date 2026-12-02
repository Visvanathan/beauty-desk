"use client";

import { useActionState, useRef, useState } from "react";
import { CheckCircleIcon, DocumentArrowDownIcon } from "@heroicons/react/24/outline";
import { sendEnquiryCode, submitEnquiry } from "@/modules/crm/public-actions";
import { Alert, Field, Input, Select, Textarea } from "@/components/ui";

type Option = { id: number; name: string };

export type EnquiryFormProps = {
  courses: Option[];
  branches: Option[];
  timings: readonly string[] | null;
  defaultCourseId?: number | null;
  defaultBranchId?: number | null;
  poster?: string;
  utm: Record<string, string>;
  landing: string;
  thankYou: string;
  whatsapp: string;
  brochureUrl: string;
  academyName: string;
  /** ask for a one-time code sent to the phone */
  otp?: boolean;
  /** the bridal and events form: event date, type and place instead of course and timing */
  bridal?: { eventTypes: readonly string[] };
};

/** The public enquiry form, then a thank-you screen with WhatsApp and the brochure. */
export function EnquiryForm(p: EnquiryFormProps) {
  const [state, action, pending] = useActionState(submitEnquiry, undefined);
  const e = state?.errors;
  const v = state?.values ?? {};
  // the code step lives outside the form, so it survives the form being re-mounted after an error
  const [code, setCode] = useState<{ sentTo?: string; sending?: boolean; message?: string; error?: string }>({});
  const phoneRef = useRef<HTMLInputElement>(null);

  if (state?.sent) {
    const text = encodeURIComponent(`Hi ${p.academyName}, I just sent ${p.bridal ? "a bridal enquiry" : "an enquiry"} on your website.`);
    return (
      <div className="py-6 text-center">
        <CheckCircleIcon className="mx-auto size-14 text-green-500" aria-hidden />
        <h2 className="mt-4 text-xl font-bold text-gray-950">Enquiry sent</h2>
        <p className="mt-2 text-gray-600">{p.thankYou}</p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
          {p.whatsapp && (
            <a
              href={`https://wa.me/${p.whatsapp.replace(/\D/g, "")}?text=${text}`}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#25D366] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:brightness-95"
            >
              <svg viewBox="0 0 24 24" className="size-5 fill-current" aria-hidden>
                <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.3 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2.1 1-2.4c.3-.3.6-.3.8-.3h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .5l-.3.5-.4.4c-.1.2-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1.1c.2-.3.4-.2.6-.1l2 .9c.3.2.5.2.6.4.1.1.1.7-.1 1.3Z" />
              </svg>
              Chat on WhatsApp now
            </a>
          )}
          {p.brochureUrl && !p.bridal && (
            <a href={p.brochureUrl} target="_blank" rel="noopener" className="inline-flex items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-gray-950 shadow-sm ring-1 ring-gray-950/10 hover:bg-gray-50">
              <DocumentArrowDownIcon className="size-5" aria-hidden />
              Course brochure
            </a>
          )}
        </div>
      </div>
    );
  }

  const sendCode = async () => {
    const phone = phoneRef.current?.value ?? "";
    if (!phone.trim()) return setCode({ error: "Enter your mobile number first." });
    setCode({ sending: true });
    const r = await sendEnquiryCode(phone);
    setCode(r.ok ? { sentTo: phone, message: "Code sent. It may take a few seconds to arrive." } : { error: r.error });
  };

  return (
    // re-mounted with what was typed after an error, since React clears a form after it is sent
    <form key={JSON.stringify(v)} action={action} className="space-y-5" noValidate>
      {state?.error && <Alert>{state.error}</Alert>}
      {/* honeypot: hidden from people, filled by bots */}
      <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden">
        <label>
          Company <input name="company" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      {p.poster && <input type="hidden" name="poster" value={p.poster} />}
      {p.bridal && <input type="hidden" name="kind" value="bridal" />}
      <input type="hidden" name="landing" value={p.landing} />
      {Object.entries(p.utm).map(([k, val]) => (
        <input key={k} type="hidden" name={k} value={val} />
      ))}

      <Field label="Your name" htmlFor="name" error={e?.name} required>
        <Input id="name" name="name" autoComplete="name" defaultValue={v.name} required />
      </Field>
      <Field label="Mobile number (WhatsApp)" htmlFor="phone" error={e?.phone} required>
        <div className="flex gap-2">
          <Input ref={phoneRef} id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="98400 12345" defaultValue={v.phone ?? code.sentTo} required />
          {p.otp && (
            <button
              type="button"
              onClick={sendCode}
              disabled={code.sending}
              className="shrink-0 rounded-lg bg-white px-3 text-sm font-semibold text-gray-950 shadow-sm ring-1 ring-gray-950/10 hover:bg-gray-50 disabled:opacity-60"
            >
              {code.sending ? "Sending…" : code.sentTo ? "Send again" : "Send code"}
            </button>
          )}
        </div>
      </Field>
      {p.otp && (
        <Field label="Code from your phone" htmlFor="otp" error={e?.otp ?? (code.error ? [code.error] : undefined)} help={code.message ?? "We send a 6-digit code to confirm your number."} required>
          <Input id="otp" name="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="123456" required />
        </Field>
      )}

      {p.bridal ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Event date" htmlFor="eventDate" error={e?.eventDate}>
              <Input id="eventDate" name="eventDate" type="date" defaultValue={v.eventDate} />
            </Field>
            <Field label="Occasion" htmlFor="eventType">
              <Select id="eventType" name="eventType" defaultValue={v.eventType ?? p.bridal.eventTypes[0]}>
                {p.bridal.eventTypes.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Venue or city" htmlFor="eventPlace" error={e?.eventPlace}>
            <Input id="eventPlace" name="eventPlace" defaultValue={v.eventPlace} placeholder="e.g. Hall name, or at the parlour" />
          </Field>
        </>
      ) : (
        <>
          {p.courses.length > 0 && (
            <Field label="Course you're interested in" htmlFor="courseId" error={e?.courseId}>
              <Select id="courseId" name="courseId" defaultValue={v.courseId ?? p.defaultCourseId ?? ""}>
                <option value="">Not sure yet</option>
                {p.courses.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </Select>
            </Field>
          )}
          {p.timings && (
            <Field label="Preferred batch timing" htmlFor="timing">
              <Select id="timing" name="timing" defaultValue={v.timing ?? ""}>
                <option value="">Any</option>
                {p.timings.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </Select>
            </Field>
          )}
        </>
      )}
      {p.branches.length > 1 && (
        <Field label="Nearest branch" htmlFor="branchId">
          <Select id="branchId" name="branchId" defaultValue={v.branchId ?? p.defaultBranchId ?? ""}>
            <option value="">Any</option>
            {p.branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </Select>
        </Field>
      )}
      <Field label="Message (optional)" htmlFor="message" error={e?.message}>
        <Textarea id="message" name="message" rows={3} className="min-h-0" defaultValue={v.message} placeholder={p.bridal ? "Number of people, services you'd like, trial date…" : "Anything you'd like to ask"} />
      </Field>
      <button type="submit" disabled={pending} className="w-full rounded-lg bg-primary-600 px-4 py-3 text-base font-semibold text-white shadow-sm hover:bg-primary-700 disabled:opacity-70">
        {pending ? "Sending…" : "Send enquiry"}
      </button>
      <p className="text-center text-xs text-gray-500">We&apos;ll only use your number to talk about your {p.bridal ? "booking" : "course"}.</p>
    </form>
  );
}
