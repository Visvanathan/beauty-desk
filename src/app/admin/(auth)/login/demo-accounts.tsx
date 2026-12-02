"use client";

import { useActionState } from "react";
import { ArrowRightIcon, BeakerIcon } from "@heroicons/react/20/solid";
import { staffLogin } from "@/modules/team/auth-actions";
import { Alert, cx } from "@/components/ui";

type DemoLogin = { name: string; email: string; password: string; role: string; sees: string };

/** Demo mode only: every demo account with a one-click sign-in. */
export function DemoAccounts({ logins, next }: { logins: DemoLogin[]; next?: string }) {
  return (
    <section aria-labelledby="demo-heading" className="w-full max-w-lg rounded-xl bg-white shadow-sm ring-1 ring-amber-500/30">
      <header className="rounded-t-xl border-b border-amber-500/20 bg-amber-50 px-6 py-5 sm:px-8">
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-700">
          <BeakerIcon className="size-4" /> Demo version
        </p>
        <h2 id="demo-heading" className="mt-1 text-lg font-bold text-gray-950">Try any role in one click</h2>
        <p className="mt-1 text-sm text-gray-600">
          This is a demo with sample data. Each account below is a different job at the academy and sees only what that job needs. Click one to sign in. No password typing needed.
        </p>
      </header>

      <ul className="divide-y divide-gray-950/5">
        {logins.map((l) => (
          <DemoRow key={l.email} login={l} next={next} />
        ))}
      </ul>

      <footer className="rounded-b-xl border-t border-gray-950/5 bg-gray-50 px-6 py-4 text-xs text-gray-500 sm:px-8">
        Staff accounts all use the password <code className="rounded bg-white px-1.5 py-0.5 font-semibold text-gray-700 ring-1 ring-gray-950/10">{logins.find((l) => l.role !== "Owner")?.password}</code>. Demo accounts are locked: their email, password and access can&apos;t be changed.
      </footer>
    </section>
  );
}

function DemoRow({ login, next }: { login: DemoLogin; next?: string }) {
  const [state, action, pending] = useActionState(staffLogin, undefined);
  const owner = login.role === "Owner";

  return (
    <li>
      <form action={action} className="group">
        <input type="hidden" name="email" value={login.email} />
        <input type="hidden" name="password" value={login.password} />
        <input type="hidden" name="next" value={next ?? ""} />
        <input type="hidden" name="remember" value="on" />
        <button
          type="submit"
          disabled={pending}
          className={cx(
            "flex w-full items-center gap-4 px-6 py-3.5 text-left transition hover:bg-gray-50 focus-visible:bg-gray-50 focus-visible:outline-none disabled:opacity-60 sm:px-8",
            owner && "bg-primary-50/40",
          )}
        >
          <span className={cx("grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold text-white", owner ? "bg-primary-600" : "bg-gray-950")}>
            {login.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("")}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2">
              <span className="text-sm font-semibold text-gray-950">{login.role}</span>
              <span className="truncate text-xs text-gray-500">{login.email}</span>
            </span>
            <span className="block truncate text-xs text-gray-500">{login.sees}</span>
            {owner && (
              <span className="mt-0.5 block text-xs text-gray-500">
                Password <code className="font-semibold text-gray-700">{login.password}</code>
              </span>
            )}
          </span>
          <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-primary-600">
            {pending ? "Signing in…" : "Sign in"} <ArrowRightIcon className="size-4 transition group-hover:translate-x-0.5" />
          </span>
        </button>
      </form>
      {state?.error && (
        <div className="px-6 pb-3 sm:px-8">
          <Alert>{state.error} (Run <code>npm run db:seed:demo</code> to create the demo accounts.)</Alert>
        </div>
      )}
    </li>
  );
}
