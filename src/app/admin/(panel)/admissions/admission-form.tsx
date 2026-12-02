"use client";

import { useActionState, useState } from "react";
import { AcademicCapIcon, BanknotesIcon, DocumentTextIcon, IdentificationIcon, PencilSquareIcon, ShieldCheckIcon, UserIcon, UsersIcon } from "@heroicons/react/24/outline";
import { admitStudent } from "@/modules/admissions/actions";
import { KIT_MODES, discountProblem, feeBase, feeSnapshot, type KitModeKey } from "@/modules/admissions/rules";
import type { PlanPart } from "@/modules/courses/fee-plans";
import { formatINR } from "@/lib/money";
import { Button, ButtonLink, Card, Checkbox, Field, Input, Select, Textarea } from "@/components/ui";
import { FormStatus } from "@/components/form-status";
import { SignaturePad } from "@/components/signature-pad";
import { ID_PROOF_TYPES } from "@/modules/students/rules";
import { discountNeedsApproval, discountPercent, needsReference, PAYMENT_MODES, type PaymentModeKey } from "@/modules/fees/rules";

type Option = { id: number; name: string };
export type AdmissionCourse = Option & { fee: number; kitFee: number; registrationFee: number; gstRate: number; gstInclusive: boolean; mode: "OFFLINE" | "ONLINE" | "HYBRID" };
export type AdmissionBatch = Option & { courseId: number; startDate: string; seatsLeft: number; branch: string };
export type AdmissionPlan = Option & { courseId: number; kind: string; parts: PlanPart[]; fullPaymentDiscount: number };
export type AdmissionPrefill = Partial<Record<"name" | "phone" | "altPhone" | "email" | "city" | "heardFrom", string>> & { leadId?: number; courseId?: number; counsellorId?: number | null };

export function AdmissionForm(p: {
  prefill: AdmissionPrefill;
  courses: AdmissionCourse[];
  batches: AdmissionBatch[];
  plans: AdmissionPlan[];
  counsellors: Option[];
  branches: Option[];
  maxDiscountPercent: number;
  isOwner: boolean;
  documents: string[];
  terms: string;
  termsVersion: string;
  paymentModes: PaymentModeKey[];
  discountReasons: string[];
}) {
  const [state, action, pending] = useActionState(admitStudent, undefined);
  const e = state?.errors;
  // what was typed, so the form can be re-mounted with it after an error (React clears forms after a submit)
  const [typed, setTyped] = useState<Record<string, string>>({});
  const val = (k: string, fallback?: string | number | null) => typed[k] ?? (fallback === null || fallback === undefined ? "" : String(fallback));

  const [courseId, setCourseId] = useState<number | "">(p.prefill.courseId ?? "");
  const course = p.courses.find((c) => c.id === courseId);
  const batches = p.batches.filter((b) => b.courseId === courseId);
  const plans = p.plans.filter((x) => x.courseId === courseId);
  const [batchId, setBatchId] = useState<number | "">("");
  const [planId, setPlanId] = useState<number | "">("");
  const [kitMode, setKitMode] = useState<KitModeKey>("INCLUDED");
  const [discount, setDiscount] = useState("");
  const [reason, setReason] = useState("");
  const [onPaper, setOnPaper] = useState(false);

  const plan = plans.find((x) => x.id === planId) ?? null;
  const base = course ? feeBase({ course, plan, kitMode }) : 0;
  const summary = course
    ? {
        base,
        fees: feeSnapshot({ course, plan, kitMode, discount: Number(discount) || 0, discountReason: reason }),
        problem: discountProblem(Number(discount) || 0, base, 100, reason, true),
        needsApproval: discountNeedsApproval(Number(discount) || 0, base, p.maxDiscountPercent, p.isOwner),
      }
    : null;
  const [payNow, setPayNow] = useState(typed.payNow ? true : !Object.keys(typed).length);
  const [payMode, setPayMode] = useState<PaymentModeKey>((typed.payMode as PaymentModeKey) || p.paymentModes[0] || "CASH");
  // the part due at admission is the usual first payment
  const dueAtAdmission = summary ? summary.fees.parts.filter((x) => x.due === "ADMISSION").reduce((a, x) => a + x.amount, 0) : 0;

  const pickCourse = (id: number | "") => {
    setCourseId(id);
    setBatchId("");
    setPlanId(p.plans.find((x) => x.courseId === id)?.id ?? "");
  };

  return (
    <form
      key={JSON.stringify(state ?? null)}
      action={action}
      onSubmit={(ev) => setTyped(Object.fromEntries([...new FormData(ev.currentTarget)].map(([k, v]) => [k, String(v)])))}
      className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]"
    >
      {p.prefill.leadId && <input type="hidden" name="leadId" value={p.prefill.leadId} />}
      <div className="space-y-6">
        <FormStatus state={state} />
        <Card icon={UserIcon} title="Personal details">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" htmlFor="name" error={e?.name} required className="sm:col-span-2">
              <Input id="name" name="name" defaultValue={val("name", p.prefill.name)} required />
            </Field>
            <Field label="Phone (WhatsApp)" htmlFor="phone" error={e?.phone} required>
              <Input id="phone" name="phone" type="tel" defaultValue={val("phone", p.prefill.phone)} required />
            </Field>
            <Field label="Second phone" htmlFor="altPhone" error={e?.altPhone}>
              <Input id="altPhone" name="altPhone" type="tel" defaultValue={val("altPhone", p.prefill.altPhone)} />
            </Field>
            <Field label="Email" htmlFor="email" error={e?.email}>
              <Input id="email" name="email" type="email" defaultValue={val("email", p.prefill.email)} />
            </Field>
            <Field label="Date of birth" htmlFor="dob">
              <Input id="dob" name="dob" type="date" defaultValue={val("dob")} />
            </Field>
            <Field label="Gender" htmlFor="gender">
              <Select id="gender" name="gender" defaultValue={val("gender")}>
                <option value="">Not given</option>
                <option value="FEMALE">Female</option>
                <option value="MALE">Male</option>
                <option value="OTHER">Other</option>
              </Select>
            </Field>
            <Field label="City" htmlFor="city">
              <Input id="city" name="city" defaultValue={val("city", p.prefill.city)} />
            </Field>
            <Field label="Address" htmlFor="address" className="sm:col-span-2">
              <Textarea id="address" name="address" rows={2} className="min-h-0" defaultValue={val("address")} />
            </Field>
            <Field label="State" htmlFor="state">
              <Input id="state" name="state" defaultValue={val("state")} />
            </Field>
            <Field label="PIN code" htmlFor="pincode">
              <Input id="pincode" name="pincode" inputMode="numeric" defaultValue={val("pincode")} />
            </Field>
          </div>
        </Card>

        <Card icon={AcademicCapIcon} title="Course">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Course" htmlFor="courseId" error={e?.courseId} required className="sm:col-span-2">
              <Select id="courseId" name="courseId" value={courseId} onChange={(ev) => pickCourse(ev.target.value ? Number(ev.target.value) : "")} required>
                <option value="">Choose a course</option>
                {p.courses.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Batch" htmlFor="batchId" error={e?.batchId} help={course && !batches.length ? "No open batches for this course. Admit now and add the batch later." : undefined}>
              <Select id="batchId" name="batchId" value={batchId} onChange={(ev) => setBatchId(ev.target.value ? Number(ev.target.value) : "")} disabled={!batches.length}>
                <option value="">No batch yet</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id} disabled={b.seatsLeft <= 0}>
                    {b.name} · starts {b.startDate}
                    {p.branches.length > 1 ? ` · ${b.branch}` : ""} · {b.seatsLeft > 0 ? `${b.seatsLeft} seats left` : "full"}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Start date" htmlFor="startDate" help="Blank = the batch's start date.">
              <Input id="startDate" name="startDate" type="date" defaultValue={val("startDate")} />
            </Field>
            <Field label="Mode" htmlFor="mode">
              <Select id="mode" name="mode" defaultValue={val("mode", course?.mode ?? "OFFLINE")} key={`mode-${courseId}`}>
                <option value="OFFLINE">Classroom</option>
                <option value="ONLINE">Online</option>
                <option value="HYBRID">Hybrid</option>
              </Select>
            </Field>
            {p.branches.length > 1 && !batchId && (
              <Field label="Branch" htmlFor="branchId" error={e?.branchId}>
                <Select id="branchId" name="branchId" defaultValue={val("branchId")}>
                  {p.branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </Select>
              </Field>
            )}
          </div>
        </Card>

        <Card icon={BanknotesIcon} title="Fees" description="Frozen at admission. The instalments and their due dates are made from the plan.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Fee plan" htmlFor="feePlanId" error={e?.feePlanId}>
              <Select id="feePlanId" name="feePlanId" value={planId} onChange={(ev) => setPlanId(ev.target.value ? Number(ev.target.value) : "")} disabled={!plans.length}>
                {!plans.length && <option value="">Full payment</option>}
                {plans.map((x) => (
                  <option key={x.id} value={x.id}>{x.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Kit" htmlFor="kitMode">
              <Select id="kitMode" name="kitMode" value={kitMode} onChange={(ev) => setKitMode(ev.target.value as KitModeKey)}>
                {Object.entries(KIT_MODES).map(([k, label]) => (
                  <option key={k} value={k}>{label}</option>
                ))}
              </Select>
            </Field>
            <Field label="Discount (₹)" htmlFor="discount" error={e?.discount ?? (summary?.problem && discount && reason ? summary.problem : undefined)} help={p.isOwner ? undefined : `Your role can give up to ${p.maxDiscountPercent}%. More waits for a manager's approval.`}>
              <Input id="discount" name="discount" inputMode="decimal" value={discount} onChange={(ev) => setDiscount(ev.target.value.replace(/[^\d.]/g, ""))} />
            </Field>
            <Field label="Discount reason" htmlFor="discountReason" error={e?.discountReason}>
              <Input id="discountReason" name="discountReason" list="discount-reasons" value={reason} onChange={(ev) => setReason(ev.target.value)} placeholder="e.g. Festival offer, referral" />
              <datalist id="discount-reasons">
                {p.discountReasons.map((x) => (
                  <option key={x} value={x} />
                ))}
              </datalist>
            </Field>
          </div>
        </Card>

        <Card icon={UsersIcon} title="Background and guardian">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Education" htmlFor="education">
              <Input id="education" name="education" defaultValue={val("education")} />
            </Field>
            <Field label="Occupation" htmlFor="occupation">
              <Input id="occupation" name="occupation" defaultValue={val("occupation")} />
            </Field>
            <Field label="Beauty experience so far" htmlFor="experience">
              <Input id="experience" name="experience" defaultValue={val("experience")} />
            </Field>
            <Field label="Goal" htmlFor="goals">
              <Select id="goals" name="goals" defaultValue={val("goals")}>
                <option value="">Not given</option>
                {["Get a job", "Open own salon", "Freelance", "Personal use"].map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </Select>
            </Field>
            <Field label="Guardian / emergency contact" htmlFor="guardianName">
              <Input id="guardianName" name="guardianName" defaultValue={val("guardianName")} />
            </Field>
            <Field label="Relation" htmlFor="guardianRelation">
              <Input id="guardianRelation" name="guardianRelation" defaultValue={val("guardianRelation")} placeholder="Mother, husband…" />
            </Field>
            <Field label="Guardian phone" htmlFor="guardianPhone" error={e?.guardianPhone}>
              <Input id="guardianPhone" name="guardianPhone" type="tel" defaultValue={val("guardianPhone")} />
            </Field>
          </div>
        </Card>

        <Card icon={IdentificationIcon} title="Photo and ID proof" description="Only the last 4 characters of the ID number are kept. Files are private to staff.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="ID type" htmlFor="idProofType" error={e?.idProofType}>
              <Select id="idProofType" name="idProofType" defaultValue={val("idProofType")}>
                <option value="">Not given</option>
                {Object.entries(ID_PROOF_TYPES).map(([k, label]) => (
                  <option key={k} value={k}>{label}</option>
                ))}
              </Select>
            </Field>
            <Field label="ID number" htmlFor="idProofNumber" error={e?.idProofNumber} help="Shown masked, e.g. XXXX XXXX 1234.">
              <Input id="idProofNumber" name="idProofNumber" autoComplete="off" />
            </Field>
            <Field label="Student photo" htmlFor="photo" error={e?.photo} help="For the ID card. A phone opens its camera." className="sm:col-span-2">
              <input id="photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp" capture="user" className="block w-full text-sm text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-gray-100 file:px-3 file:py-2 file:text-sm file:font-semibold" />
            </Field>
          </div>
        </Card>

        {p.documents.length > 0 && (
          <Card icon={DocumentTextIcon} title="Documents" description="Upload what the student has brought. Anything left blank is marked “to collect” on their profile.">
            <ul className="divide-y divide-gray-950/5">
              {p.documents.map((kind, i) => (
                <li key={kind} className="grid gap-2 py-3 first:pt-0 last:pb-0 sm:grid-cols-[12rem_minmax(0,1fr)] sm:items-center">
                  <label htmlFor={`doc_${i}`} className="text-sm font-medium text-gray-950">{kind}</label>
                  <div>
                    <input id={`doc_${i}`} name={`doc_${i}`} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="block w-full text-sm text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-gray-100 file:px-3 file:py-2 file:text-sm file:font-semibold" />
                    {e?.[`doc_${i}`] && <p className="mt-1 text-sm text-red-600">{e[`doc_${i}`]![0]}</p>}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <Card icon={PencilSquareIcon} title="Terms and signature" description={p.termsVersion ? `Terms version ${p.termsVersion}` : undefined}>
          <div className="space-y-4">
            <div className="max-h-56 overflow-y-auto whitespace-pre-line rounded-lg bg-gray-50 p-4 text-sm leading-6 text-gray-700" tabIndex={0} aria-label="Terms and refund policy">
              {p.terms || "No terms set yet. Add them in Settings → Admissions."}
            </div>
            <div>
              <Checkbox name="termsAccepted" label="The student has read and agrees to the terms and refund policy" defaultChecked={!!typed.termsAccepted} required />
              {e?.termsAccepted && <p className="mt-1 text-sm text-red-600">{e.termsAccepted[0]}</p>}
            </div>
            <div>
              <p className="mb-2 text-sm font-medium text-gray-950">Student&apos;s signature</p>
              <SignaturePad name="signature" disabled={onPaper} />
              {e?.signature && <p className="mt-1 text-sm text-red-600">{e.signature[0]}</p>}
            </div>
            <Checkbox name="signedOnPaper" label="Signed on the printed form instead" checked={onPaper} onChange={(ev) => setOnPaper(ev.target.checked)} />
          </div>
        </Card>
      </div>

      <div className="space-y-6">
        <Card title="Fee summary">
          {summary ? (
            <dl className="space-y-2 text-sm">
              {[
                ["Course fee", summary.fees.courseFee],
                ["Kit", summary.fees.kitFee],
                ["Registration", summary.fees.registrationFee],
                ["Full-payment discount", -summary.fees.planDiscount],
                ["Discount", -summary.fees.discount],
              ]
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k as string} className="flex justify-between">
                    <dt className="text-gray-500">{k}</dt>
                    <dd>{formatINR(v as number)}</dd>
                  </div>
                ))}
              {summary.fees.gst > 0 && (
                <div className="flex justify-between">
                  <dt className="text-gray-500">GST {summary.fees.gstRate}%{summary.fees.gstInclusive ? " (included)" : ""}</dt>
                  <dd>{formatINR(summary.fees.gst)}</dd>
                </div>
              )}
              <div className="flex justify-between border-t border-gray-200 pt-2 text-base font-semibold">
                <dt>Total</dt>
                <dd>{formatINR(summary.fees.total)}</dd>
              </div>
              {summary.fees.parts.length > 1 && (
                <ul className="mt-3 space-y-1 rounded-lg bg-gray-50 p-3 text-xs text-gray-600">
                  {summary.fees.parts.map((x) => (
                    <li key={x.label} className="flex justify-between">
                      <span>{x.label}</span>
                      <span>{formatINR(x.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {summary.problem && Number(discount) > 0 && <p className="text-xs text-red-600">{summary.problem}</p>}
              {!summary.problem && summary.needsApproval && (
                <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800 ring-1 ring-amber-600/20">
                  {discountPercent(Number(discount) || 0, summary.base)}% is above your {p.maxDiscountPercent}% limit. The admission is saved as a draft and waits for a manager&apos;s approval (no seat or payment until then).
                </p>
              )}
            </dl>
          ) : (
            <p className="text-sm text-gray-500">Choose a course to see the fee.</p>
          )}
        </Card>

        <Card icon={BanknotesIcon} title="First payment">
          {summary?.needsApproval ? (
            <p className="text-sm text-gray-500">Take the first payment after the discount is approved.</p>
          ) : (
            <div className="space-y-4">
              <Checkbox name="payNow" label="Take the first payment now" help="A numbered receipt is made. Untick to collect later (Fees → Collect fee, or a payment link)." checked={payNow} onChange={(ev) => setPayNow(ev.target.checked)} />
              {payNow && (
                <>
                  <Field label="Amount" htmlFor="payAmount" required error={e?.payAmount}>
                    <Input id="payAmount" name="payAmount" inputMode="decimal" required defaultValue={val("payAmount", dueAtAdmission || "")} key={`pay-${dueAtAdmission}`} />
                  </Field>
                  <Field label="Mode" htmlFor="payMode" error={e?.payMode}>
                    <Select id="payMode" name="payMode" value={payMode} onChange={(ev) => setPayMode(ev.target.value as PaymentModeKey)}>
                      {p.paymentModes.map((m) => (
                        <option key={m} value={m}>{PAYMENT_MODES[m]}</option>
                      ))}
                    </Select>
                  </Field>
                  {payMode !== "CASH" && (
                    <Field label={payMode === "CHEQUE" ? "Cheque number" : "Reference"} htmlFor="payReference" required={needsReference(payMode)}>
                      <Input id="payReference" name="payReference" required={needsReference(payMode)} maxLength={120} defaultValue={val("payReference")} autoComplete="off" />
                    </Field>
                  )}
                </>
              )}
            </div>
          )}
        </Card>

        <Card icon={ShieldCheckIcon} title="Consent and source">
          <div className="space-y-4">
            <Checkbox name="whatsappConsent" label="WhatsApp messages" help="Class reminders, fee reminders and certificates." defaultChecked={typed.whatsappConsent ? true : !Object.keys(typed).length} />
            <Checkbox name="photoConsent" label="Photos and videos for marketing" help="Asked separately: students' looks are often posted on Instagram." defaultChecked={!!typed.photoConsent} />
            <Field label="How did they hear about us" htmlFor="heardFrom">
              <Input id="heardFrom" name="heardFrom" defaultValue={val("heardFrom", p.prefill.heardFrom)} />
            </Field>
            <Field label="Counsellor (gets the credit)" htmlFor="counsellorId">
              <Select id="counsellorId" name="counsellorId" defaultValue={val("counsellorId", p.prefill.counsellorId)}>
                <option value="">Nobody</option>
                {p.counsellors.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Notes" htmlFor="notes">
              <Textarea id="notes" name="notes" rows={2} className="min-h-0" defaultValue={val("notes")} />
            </Field>
          </div>
        </Card>

        <div className="flex gap-3">
          <Button type="submit" disabled={pending} className="flex-1">{pending ? "Admitting…" : "Admit student"}</Button>
          <ButtonLink href={p.prefill.leadId ? `/admin/enquiries/${p.prefill.leadId}` : "/admin/admissions"} variant="secondary">Cancel</ButtonLink>
        </div>
      </div>
    </form>
  );
}
