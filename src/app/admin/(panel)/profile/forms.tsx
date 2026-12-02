"use client";

import { useActionState } from "react";
import { changePassword, updateProfile } from "@/modules/team/profile-actions";
import { KeyIcon, UserCircleIcon } from "@heroicons/react/24/outline";
import { Button, Card, Field, Input } from "@/components/ui";
import { FormStatus } from "@/components/form-status";

export function ProfileForm({ name, phone, email }: { name: string; phone: string | null; email: string }) {
  const [state, action, pending] = useActionState(updateProfile, undefined);
  return (
    <Card icon={UserCircleIcon} title="Your details" description="Your name and phone number.">
      <form action={action} className="space-y-4">
        <FormStatus state={state} />
        <Field label="Email" help="Ask an Owner to change your sign-in email.">
          <Input value={email} disabled readOnly />
        </Field>
        <Field label="Name" htmlFor="name" error={state?.errors?.name}>
          <Input id="name" name="name" defaultValue={name} required />
        </Field>
        <Field label="Phone" htmlFor="phone" error={state?.errors?.phone}>
          <Input id="phone" name="phone" defaultValue={phone ?? ""} inputMode="tel" />
        </Field>
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
      </form>
    </Card>
  );
}

export function PasswordForm() {
  const [state, action, pending] = useActionState(changePassword, undefined);
  return (
    <Card icon={KeyIcon} title="Change password" description="Other devices are signed out when you change it.">
      <form action={action} className="space-y-4">
        <FormStatus state={state} />
        <Field label="Current password" htmlFor="current" error={state?.errors?.current}>
          <Input id="current" name="current" type="password" autoComplete="current-password" required />
        </Field>
        <Field label="New password" htmlFor="password" help="At least 8 characters, with a letter and a number." error={state?.errors?.password}>
          <Input id="password" name="password" type="password" autoComplete="new-password" required />
        </Field>
        <Field label="Repeat new password" htmlFor="confirm" error={state?.errors?.confirm}>
          <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
        </Field>
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Change password"}</Button>
      </form>
    </Card>
  );
}
