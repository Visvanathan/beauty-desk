"use client";

import { useActionState, useState } from "react";
import { AcademicCapIcon, BanknotesIcon, BuildingStorefrontIcon, DocumentCheckIcon, GlobeAltIcon } from "@heroicons/react/24/outline";
import { saveCourse } from "@/modules/courses/actions";
import { COURSE_LEVELS, COURSE_MODES, COURSE_STATUSES, DURATION_UNITS } from "@/modules/courses/slug";
import { formatINR, gstBreakup } from "@/lib/money";
import { AffixInput, Button, ButtonLink, Card, Checkbox, Field, Input, Select, Textarea } from "@/components/ui";
import { FormStatus } from "@/components/form-status";
import { ImageInput } from "@/components/image-input";

export type CourseData = {
  id: number;
  name: string;
  code: string;
  categoryId: number;
  mode: keyof typeof COURSE_MODES;
  level: keyof typeof COURSE_LEVELS;
  durationValue: number;
  durationUnit: keyof typeof DURATION_UNITS;
  totalHours: number | null;
  summary: string | null;
  description: string | null;
  highlights: string[];
  image: string | null;
  fee: number;
  kitFee: number;
  registrationFee: number;
  gstRate: number;
  gstInclusive: boolean;
  status: keyof typeof COURSE_STATUSES;
  featured: boolean;
  sortOrder: number;
  branchIds: number[];
  rules: { minAttendance: number; assessmentsPassed: boolean; feesPaid: boolean; lessonsCompleted: boolean };
};

export function CourseForm({
  course,
  categories,
  branches,
  readOnly,
}: {
  course?: CourseData;
  categories: { id: number; name: string }[];
  branches: { id: number; name: string }[];
  readOnly?: boolean;
}) {
  const [state, action, pending] = useActionState(saveCourse.bind(null, course?.id ?? null), undefined);
  const e = state?.errors;
  const [fee, setFee] = useState(course?.fee ?? 0);
  const [kitFee, setKitFee] = useState(course?.kitFee ?? 0);
  const [regFee, setRegFee] = useState(course?.registrationFee ?? 0);
  const [gstRate, setGstRate] = useState(course?.gstRate ?? 0);
  const [inclusive, setInclusive] = useState(course?.gstInclusive ?? true);
  const [mode, setMode] = useState(course?.mode ?? "OFFLINE");
  const total = fee + kitFee + regFee;
  const tax = gstBreakup(total, gstRate, inclusive);

  return (
    <form action={action} className="space-y-6">
      <FormStatus state={state} />
      <fieldset disabled={readOnly} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="min-w-0 space-y-6">
          <Card icon={AcademicCapIcon} title="Course" description="The name and code students see on receipts and certificates.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Course name" htmlFor="name" error={e?.name} required className="sm:col-span-2">
                <Input id="name" name="name" defaultValue={course?.name} required placeholder="Professional Bridal Makeup" />
              </Field>
              <Field label="Code" htmlFor="code" error={e?.code} required help="Used in certificate numbers, e.g. BMK">
                <Input id="code" name="code" defaultValue={course?.code} required maxLength={10} className="uppercase" />
              </Field>
              <Field label="Category" htmlFor="categoryId" error={e?.categoryId} required>
                <Select id="categoryId" name="categoryId" defaultValue={course?.categoryId ?? ""} required>
                  <option value="" disabled>Choose…</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </Select>
              </Field>
              <Field label="How it's taught" htmlFor="mode" error={e?.mode}>
                <Select id="mode" name="mode" value={mode} onChange={(ev) => setMode(ev.target.value as typeof mode)}>
                  <option value="OFFLINE">Classroom (Direct Course)</option>
                  <option value="ONLINE">Online (recorded lessons)</option>
                  <option value="HYBRID">Hybrid (classroom + online)</option>
                </Select>
              </Field>
              <Field label="Level" htmlFor="level" error={e?.level}>
                <Select id="level" name="level" defaultValue={course?.level ?? "BEGINNER"}>
                  {Object.entries(COURSE_LEVELS).map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Duration" htmlFor="durationValue" error={e?.durationValue}>
                <div className="flex gap-2">
                  <Input id="durationValue" name="durationValue" type="number" min={1} max={365} defaultValue={course?.durationValue ?? 1} className="w-24" />
                  <Select name="durationUnit" defaultValue={course?.durationUnit ?? "MONTHS"} aria-label="Duration unit">
                    {Object.entries(DURATION_UNITS).map(([v, l]) => (
                      <option key={v} value={v}>{l}</option>
                    ))}
                  </Select>
                </div>
              </Field>
              <Field
                label="Total class hours"
                htmlFor="totalHours"
                error={e?.totalHours}
                help={mode === "ONLINE" ? "Optional for online courses." : "Batches without an end date stop making classes once these hours are covered."}
              >
                <Input id="totalHours" name="totalHours" type="number" min={1} defaultValue={course?.totalHours ?? ""} placeholder="e.g. 60" />
              </Field>
            </div>
          </Card>

          <Card icon={GlobeAltIcon} title="On the website" description="Shown on the public course page once the website is built.">
            <div className="grid gap-4">
              <Field label="Short summary" htmlFor="summary" error={e?.summary} help="One or two lines for course cards.">
                <Input id="summary" name="summary" maxLength={300} defaultValue={course?.summary ?? ""} />
              </Field>
              <Field label="Description" htmlFor="description" error={e?.description}>
                <Textarea id="description" name="description" rows={6} defaultValue={course?.description ?? ""} />
              </Field>
              <Field label="Highlights" htmlFor="highlights" error={e?.highlights} help="One per line, e.g. “Practice on real models”.">
                <Textarea id="highlights" name="highlights" rows={4} defaultValue={course?.highlights.join("\n") ?? ""} />
              </Field>
              <Field label="Cover image" error={e?.imageFile} help="Shown on course cards and the course page. A landscape photo (4:3) works best.">
                <ImageInput name="imageFile" current={course?.image} />
              </Field>
              <Field label="Or an image link" htmlFor="image" error={e?.image} help="Used only when no file is uploaded.">
                <Input id="image" name="image" defaultValue={course?.image ?? ""} placeholder="https://…" />
              </Field>
            </div>
          </Card>

          <Card icon={DocumentCheckIcon} title="Certificate rules" description="A student gets the certificate only when every ticked rule is met. An Owner or Manager can still issue it with a reason.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Minimum attendance" htmlFor="minAttendance" error={e?.minAttendance}>
                <AffixInput id="minAttendance" name="minAttendance" type="number" min={0} max={100} suffix="%" defaultValue={course?.rules.minAttendance ?? 75} />
              </Field>
            </div>
            <div className="mt-5 space-y-3">
              <Checkbox name="assessmentsPassed" label="All assessments passed" defaultChecked={course?.rules.assessmentsPassed ?? true} />
              <Checkbox name="feesPaid" label="Fees fully paid" defaultChecked={course?.rules.feesPaid ?? true} />
              <Checkbox name="lessonsCompleted" label="Online lessons completed" help="Online and hybrid courses" defaultChecked={course?.rules.lessonsCompleted ?? true} />
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card icon={BanknotesIcon} title="Fees" description="Copied onto each admission, so changing them later doesn't change what admitted students pay.">
            <div className="grid gap-4">
              <Field label="Course fee" htmlFor="fee" error={e?.fee} required>
                <AffixInput id="fee" name="fee" type="number" min={0} step="1" prefix="₹" required defaultValue={course?.fee ?? ""} onChange={(ev) => setFee(Number(ev.target.value) || 0)} />
              </Field>
              <Field label="Kit fee" htmlFor="kitFee" error={e?.kitFee} help="0 if the kit is included or students bring their own.">
                <AffixInput id="kitFee" name="kitFee" type="number" min={0} step="1" prefix="₹" defaultValue={course?.kitFee ?? 0} onChange={(ev) => setKitFee(Number(ev.target.value) || 0)} />
              </Field>
              <Field label="Registration fee" htmlFor="registrationFee" error={e?.registrationFee}>
                <AffixInput id="registrationFee" name="registrationFee" type="number" min={0} step="1" prefix="₹" defaultValue={course?.registrationFee ?? 0} onChange={(ev) => setRegFee(Number(ev.target.value) || 0)} />
              </Field>
              <Field label="GST" htmlFor="gstRate" error={e?.gstRate}>
                <Select id="gstRate" name="gstRate" value={String(gstRate)} onChange={(ev) => setGstRate(Number(ev.target.value))}>
                  <option value="0">No GST</option>
                  <option value="5">5%</option>
                  <option value="12">12%</option>
                  <option value="18">18%</option>
                </Select>
              </Field>
              {gstRate > 0 && <Checkbox name="gstInclusive" label="Fees include GST" checked={inclusive} onChange={(ev) => setInclusive(ev.target.checked)} />}
              {gstRate === 0 && <input type="hidden" name="gstInclusive" value="on" />}
              <dl className="space-y-1 rounded-lg bg-gray-50 p-3 text-sm">
                {gstRate > 0 && (
                  <>
                    <div className="flex justify-between text-gray-500"><dt>Before GST</dt><dd>{formatINR(tax.taxable)}</dd></div>
                    <div className="flex justify-between text-gray-500"><dt>GST {gstRate}%</dt><dd>{formatINR(tax.gst)}</dd></div>
                  </>
                )}
                <div className="flex justify-between font-semibold"><dt>Student pays</dt><dd>{formatINR(tax.total)}</dd></div>
              </dl>
            </div>
          </Card>

          <Card icon={BuildingStorefrontIcon} title="Publishing">
            <div className="grid gap-4">
              <Field label="Status" htmlFor="status" error={e?.status} help="Only published courses take new admissions and show on the website.">
                <Select id="status" name="status" defaultValue={course?.status ?? "DRAFT"}>
                  {Object.entries(COURSE_STATUSES).map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </Select>
              </Field>
              <Checkbox name="featured" label="Featured" help="Shown first on the website" defaultChecked={course?.featured ?? false} />
              <Field label="Sort order" htmlFor="sortOrder" help="Lower numbers come first.">
                <Input id="sortOrder" name="sortOrder" type="number" min={0} defaultValue={course?.sortOrder ?? 0} />
              </Field>
              {branches.length > 1 ? (
                <fieldset>
                  <legend className="text-sm font-medium text-gray-950">Runs at</legend>
                  <div className="mt-2 space-y-2">
                    {branches.map((b) => (
                      <Checkbox key={b.id} name="branchIds" value={String(b.id)} label={b.name} defaultChecked={course ? course.branchIds.includes(b.id) : true} />
                    ))}
                  </div>
                  {e?.branchIds && <p className="mt-1 text-xs text-red-600">{e.branchIds[0]}</p>}
                </fieldset>
              ) : (
                branches.map((b) => <input key={b.id} type="hidden" name="branchIds" value={b.id} />)
              )}
            </div>
          </Card>
        </div>
      </fieldset>

      {!readOnly && (
        <div className="flex gap-3">
          <Button type="submit" disabled={pending}>{pending ? "Saving…" : course ? "Save course" : "Create course"}</Button>
          <ButtonLink href="/admin/courses" variant="secondary">Cancel</ButtonLink>
        </div>
      )}
    </form>
  );
}
