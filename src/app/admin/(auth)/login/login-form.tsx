"use client";

import { useActionState, useState } from "react";
import { EyeIcon, EyeSlashIcon } from "@heroicons/react/20/solid";
import { staffLogin } from "@/modules/team/auth-actions";
import { Alert, Button, Checkbox, Field, Input } from "@/components/ui";

export function LoginForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState(staffLogin, undefined);
  const [show, setShow] = useState(false);

  return (
    <form action={action} className="grid gap-y-6">
      {state?.error && <Alert>{state.error}</Alert>}
      <input type="hidden" name="next" value={next ?? ""} />
      <Field label="Email address" htmlFor="email" required>
        <Input id="email" name="email" type="email" autoComplete="username" required defaultValue={state?.email} autoFocus />
      </Field>
      <Field label="Password" htmlFor="password" required>
        <div className="flex rounded-lg bg-white shadow-sm ring-1 ring-inset ring-gray-950/10 focus-within:ring-2 focus-within:ring-primary-600">
          <input
            id="password"
            name="password"
            type={show ? "text" : "password"}
            autoComplete="current-password"
            required
            className="block w-full min-w-0 rounded-lg border-0 bg-transparent px-3 py-2 text-sm text-gray-950 focus:ring-0 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            className="flex items-center border-l border-gray-950/10 px-3 text-gray-500 hover:text-gray-700"
            aria-label={show ? "Hide password" : "Show password"}
          >
            {show ? <EyeSlashIcon className="size-5" /> : <EyeIcon className="size-5" />}
          </button>
        </div>
      </Field>
      <Checkbox name="remember" label="Remember me" defaultChecked />
      <Button type="submit" variant="solid" disabled={pending} className="w-full">
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
