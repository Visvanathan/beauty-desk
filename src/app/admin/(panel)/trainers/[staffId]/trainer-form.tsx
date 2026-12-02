"use client";

import { useActionState } from "react";
import { AcademicCapIcon, BanknotesIcon, BookOpenIcon } from "@heroicons/react/24/outline";
import { saveTrainer } from "@/modules/batches/actions";
import { PAY_TYPES } from "@/modules/batches/trainer-labels";
import { AffixInput, Button, ButtonLink, Card, Checkbox, Field, Input, Select, Textarea } from "@/components/ui";
import { FormStatus } from "@/components/form-status";

export type TrainerData = {
  photo: string | null;
  signature: string | null;
  bio: string | null;
  specialisations: string | null;
  experienceYears: number | null;
  instagram: string | null;
  showOnSite: boolean;
  payType: keyof typeof PAY_TYPES;
  payAmount: number;
  isActive: boolean;
  courseIds: number[];
};

const fileClass = "block w-full text-sm text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-gray-100 file:px-3 file:py-2 file:text-sm file:font-semibold";

export function TrainerForm({ staffId, name, trainer, courses, readOnly, canSeePay }: { staffId: number; name: string; trainer?: TrainerData; courses: { id: number; name: string }[]; readOnly: boolean; canSeePay: boolean }) {
  const [state, action, pending] = useActionState(saveTrainer.bind(null, staffId), undefined);
  const e = state?.errors;

  return (
    <form action={action} className="space-y-6">
      <FormStatus state={state} />
      <fieldset disabled={readOnly} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="min-w-0 space-y-6">
          <Card icon={AcademicCapIcon} title="Profile" description="Shown on the website's course pages when “Show on website” is on.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Photo" htmlFor="photo" error={e?.photo} className="sm:col-span-2" help="Shown on the website's trainers page. A square, well-lit face photo works best. JPG, PNG or WebP, up to 5 MB.">
                <div className="flex items-center gap-4">
                  {trainer?.photo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={trainer.photo} alt={`Photo of ${name}`} className="size-20 shrink-0 rounded-full object-cover ring-1 ring-gray-950/10" />
                  ) : (
                    <div className="grid size-20 shrink-0 place-items-center rounded-full bg-gray-100 text-xs text-gray-400">No photo</div>
                  )}
                  <div className="min-w-0 flex-1 space-y-2">
                    <input id="photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp" className={fileClass} />
                    {trainer?.photo && <Checkbox name="removePhoto" label="Remove photo" />}
                  </div>
                </div>
              </Field>
              <Field label="Certificate signature" htmlFor="signature" error={e?.signature} className="sm:col-span-2" help="Printed on the certificates of batches this trainer leads. A transparent PNG works best, up to 2 MB.">
                <div className="flex items-center gap-4">
                  {trainer?.signature ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={trainer.signature} alt={`Signature of ${name}`} className="h-12 w-32 shrink-0 rounded-lg bg-white object-contain ring-1 ring-gray-950/10" />
                  ) : (
                    <div className="grid h-12 w-32 shrink-0 place-items-center rounded-lg bg-gray-100 text-xs text-gray-400">No signature</div>
                  )}
                  <div className="min-w-0 flex-1 space-y-2">
                    <input id="signature" name="signature" type="file" accept="image/png,image/jpeg,image/webp" className={fileClass} disabled={readOnly} />
                    {trainer?.signature && <Checkbox name="removeSignature" label="Remove signature" />}
                  </div>
                </div>
              </Field>
              <Field label="Specialisations" htmlFor="specialisations" error={e?.specialisations} className="sm:col-span-2" help="e.g. Bridal, HD makeup, airbrush">
                <Input id="specialisations" name="specialisations" defaultValue={trainer?.specialisations ?? ""} />
              </Field>
              <Field label="Years of experience" htmlFor="experienceYears" error={e?.experienceYears}>
                <Input id="experienceYears" name="experienceYears" type="number" min={0} max={60} defaultValue={trainer?.experienceYears ?? ""} />
              </Field>
              <Field label="Instagram" htmlFor="instagram" error={e?.instagram}>
                <AffixInput id="instagram" name="instagram" prefix="@" defaultValue={trainer?.instagram ?? ""} />
              </Field>
              <Field label="About" htmlFor="bio" error={e?.bio} className="sm:col-span-2">
                <Textarea id="bio" name="bio" rows={5} defaultValue={trainer?.bio ?? ""} />
              </Field>
            </div>
            <div className="mt-5 space-y-3">
              <Checkbox name="showOnSite" label="Show on website" defaultChecked={trainer?.showOnSite ?? true} />
              <Checkbox name="isActive" label="Teaching now" help="Off = not offered for new batches. Past classes stay linked." defaultChecked={trainer?.isActive ?? true} />
            </div>
          </Card>

          <Card icon={BookOpenIcon} title="Courses they can teach" description="Batches of these courses suggest this trainer first.">
            {courses.length === 0 ? (
              <p className="text-sm text-gray-500">No courses yet.</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {courses.map((c) => (
                  <Checkbox key={c.id} name="courseIds" value={String(c.id)} label={c.name} defaultChecked={trainer?.courseIds.includes(c.id)} />
                ))}
              </div>
            )}
          </Card>
        </div>

        <Card icon={BanknotesIcon} title="Pay" description="The default pay rule. Monthly payout statements come with the expenses phase.">
          {canSeePay ? (
            <div className="grid gap-4">
              <Field label="Paid" htmlFor="payType" error={e?.payType}>
                <Select id="payType" name="payType" defaultValue={trainer?.payType ?? "PER_SESSION"}>
                  {Object.entries(PAY_TYPES).map(([v, p]) => (
                    <option key={v} value={v}>{p.label}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Amount" htmlFor="payAmount" error={e?.payAmount} help="Rupees, or a percentage for “% of batch fees”.">
                <Input id="payAmount" name="payAmount" type="number" min={0} step="1" defaultValue={trainer?.payAmount ?? 0} />
              </Field>
            </div>
          ) : (
            <>
              <input type="hidden" name="payType" value={trainer?.payType ?? "PER_SESSION"} />
              <input type="hidden" name="payAmount" value={trainer?.payAmount ?? 0} />
              <p className="text-sm text-gray-500">Only shown to Owners and staff who can see money figures.</p>
            </>
          )}
        </Card>
      </fieldset>
      {!readOnly && (
        <div className="flex gap-3">
          <Button type="submit" disabled={pending}>{pending ? "Saving…" : trainer ? "Save trainer" : "Create trainer profile"}</Button>
          <ButtonLink href="/admin/trainers" variant="secondary">Cancel</ButtonLink>
        </div>
      )}
    </form>
  );
}
