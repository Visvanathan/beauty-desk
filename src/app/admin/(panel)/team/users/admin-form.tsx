"use client";

import { useActionState } from "react";
import { saveAdmin } from "@/modules/team/team-actions";
import { UserCircleIcon } from "@heroicons/react/24/outline";
import { Button, ButtonLink, Card, Checkbox, Field, Input, Select } from "@/components/ui";
import { FormStatus } from "@/components/form-status";

type AdminData = { id: number; name: string; email: string; phone: string | null; roleId: number; isActive: boolean; branchIds: number[] };

export function AdminForm({ admin, roles, branches }: { admin?: AdminData; roles: { id: number; name: string }[]; branches: { id: number; name: string }[] }) {
  const [state, action, pending] = useActionState(saveAdmin.bind(null, admin?.id ?? null), undefined);
  const e = state?.errors;

  return (
    <form action={action} className="space-y-6">
      <FormStatus state={state} />
      <Card icon={UserCircleIcon} title="Details" description="Their name, sign-in email and what they can do.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" htmlFor="name" error={e?.name}>
            <Input id="name" name="name" defaultValue={admin?.name} required />
          </Field>
          <Field label="Email (used to sign in)" htmlFor="email" error={e?.email}>
            <Input id="email" name="email" type="email" defaultValue={admin?.email} required />
          </Field>
          <Field label="Phone" htmlFor="phone" error={e?.phone}>
            <Input id="phone" name="phone" defaultValue={admin?.phone ?? ""} inputMode="tel" />
          </Field>
          <Field label="Role" htmlFor="roleId" error={e?.roleId}>
            <Select id="roleId" name="roleId" defaultValue={admin?.roleId ?? ""} required>
              <option value="" disabled>Choose a role</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </Select>
          </Field>
          <Field
            label={admin ? "New password" : "Password"}
            htmlFor="password"
            help={admin ? "Leave blank to keep the current password." : "At least 8 characters, with a letter and a number."}
            error={e?.password}
          >
            <Input id="password" name="password" type="password" autoComplete="new-password" required={!admin} />
          </Field>
        </div>
        {branches.length > 1 ? (
          <fieldset className="mt-5">
            <legend className="text-sm font-medium text-gray-950">Branches</legend>
            <p className="text-xs text-gray-500">They only see records from these branches, unless their role covers all branches.</p>
            <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
              {branches.map((b) => (
                <Checkbox key={b.id} name="branchIds" value={String(b.id)} label={b.name} defaultChecked={admin ? admin.branchIds.includes(b.id) : true} />
              ))}
            </div>
            {e?.branchIds && <p className="mt-1 text-xs text-red-600">{e.branchIds[0]}</p>}
          </fieldset>
        ) : (
          branches.map((b) => <input key={b.id} type="hidden" name="branchIds" value={b.id} />)
        )}
        <div className="mt-5">
          <Checkbox name="isActive" label="Active" help="Switched-off staff can't sign in." defaultChecked={admin?.isActive ?? true} />
          {e?.isActive && <p className="mt-1 text-xs text-red-600">{e.isActive[0]}</p>}
        </div>
      </Card>
      <div className="flex gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : admin ? "Save changes" : "Create"}</Button>
        <ButtonLink href="/admin/team/users" variant="secondary">Cancel</ButtonLink>
      </div>
    </form>
  );
}
