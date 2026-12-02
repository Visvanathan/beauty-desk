"use client";

import { useActionState } from "react";
import { BuildingStorefrontIcon, MapPinIcon, PhoneIcon } from "@heroicons/react/24/outline";
import { saveBranch } from "@/modules/branches/actions";
import { Button, ButtonLink, Card, Checkbox, Field, Input, Textarea } from "@/components/ui";
import { FormStatus } from "@/components/form-status";

export type BranchData = {
  id: number;
  name: string;
  code: string;
  address: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  gstin: string | null;
  lat: string | null;
  lng: string | null;
  attendanceRadiusM: number | null;
  hasAcademy: boolean;
  hasParlour: boolean;
  isActive: boolean;
  sortOrder: number;
};

export function BranchForm({ branch }: { branch?: BranchData }) {
  const [state, action, pending] = useActionState(saveBranch.bind(null, branch?.id ?? null), undefined);
  const e = state?.errors;

  return (
    <form action={action} className="space-y-6">
      <FormStatus state={state} />
      <Card icon={BuildingStorefrontIcon} title="Branch" description="The code goes into admission, receipt and invoice numbers, so keep it short and don't change it once numbers are issued.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" htmlFor="name" error={e?.name} required>
            <Input id="name" name="name" defaultValue={branch?.name} required placeholder="e.g. Anna Nagar" />
          </Field>
          <Field label="Code" htmlFor="code" error={e?.code} required help="2–10 letters or digits, e.g. CHN">
            <Input id="code" name="code" defaultValue={branch?.code} required maxLength={10} className="uppercase" />
          </Field>
          <Field label="Address" htmlFor="address" error={e?.address} className="sm:col-span-2">
            <Textarea id="address" name="address" rows={2} defaultValue={branch?.address ?? ""} />
          </Field>
        </div>
        <div className="mt-5 flex flex-wrap gap-x-8 gap-y-3">
          <Checkbox name="hasAcademy" label="Runs the academy" help="Classes, batches, admissions" defaultChecked={branch?.hasAcademy ?? true} />
          <Checkbox name="hasParlour" label="Runs a parlour" help="Appointments and billing" defaultChecked={branch?.hasParlour ?? false} />
          <Checkbox name="isActive" label="Active" help="Closed branches are hidden from new records" defaultChecked={branch?.isActive ?? true} />
        </div>
        {(e?.hasAcademy || e?.isActive) && <p className="mt-2 text-xs text-red-600">{e?.hasAcademy?.[0] ?? e?.isActive?.[0]}</p>}
      </Card>

      <Card icon={PhoneIcon} title="Contact" description="Shown on receipts, ID cards and messages from this branch. Blank = the academy's main details.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Phone" htmlFor="phone" error={e?.phone}>
            <Input id="phone" name="phone" inputMode="tel" defaultValue={branch?.phone ?? ""} />
          </Field>
          <Field label="WhatsApp" htmlFor="whatsapp" error={e?.whatsapp} help="With country code, digits only">
            <Input id="whatsapp" name="whatsapp" inputMode="tel" defaultValue={branch?.whatsapp ?? ""} />
          </Field>
          <Field label="Email" htmlFor="email" error={e?.email}>
            <Input id="email" name="email" type="email" defaultValue={branch?.email ?? ""} />
          </Field>
          <Field label="GSTIN" htmlFor="gstin" error={e?.gstin} help="Only if different from the academy's">
            <Input id="gstin" name="gstin" defaultValue={branch?.gstin ?? ""} />
          </Field>
        </div>
      </Card>

      <Card
        icon={MapPinIcon}
        title="Location for attendance"
        description="Optional. When set, students must be within this distance of the branch to mark attendance by QR. Copy the latitude and longitude from Google Maps (right-click the building)."
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Latitude" htmlFor="lat" error={e?.lat}>
            <Input id="lat" name="lat" inputMode="decimal" defaultValue={branch?.lat ?? ""} placeholder="13.0850" />
          </Field>
          <Field label="Longitude" htmlFor="lng" error={e?.lng}>
            <Input id="lng" name="lng" inputMode="decimal" defaultValue={branch?.lng ?? ""} placeholder="80.2101" />
          </Field>
          <Field label="Allowed distance (metres)" htmlFor="attendanceRadiusM" error={e?.attendanceRadiusM} help="Blank = no location check">
            <Input id="attendanceRadiusM" name="attendanceRadiusM" inputMode="numeric" defaultValue={branch?.attendanceRadiusM ?? ""} placeholder="150" />
          </Field>
        </div>
        <input type="hidden" name="sortOrder" value={branch?.sortOrder ?? 0} />
      </Card>

      <div className="flex gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : branch ? "Save changes" : "Add branch"}</Button>
        <ButtonLink href="/admin/settings/branches" variant="secondary">Cancel</ButtonLink>
      </div>
    </form>
  );
}
