"use client";

import { useActionState } from "react";
import { setStudentPassword, type StudentPasswordState } from "@/modules/students/actions";

const initial: StudentPasswordState = {};

export function StudentPasswordForm({ studentId }: { studentId: number }) {
  const [state, action, pending] = useActionState(setStudentPassword, initial);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="studentId" value={studentId} />
      <label htmlFor="student-password" className="block text-sm font-medium text-gray-950">Set or reset password</label>
      <input id="student-password" name="password" type="password" minLength={8} maxLength={128} autoComplete="new-password" required className="block w-full rounded-lg border-0 bg-white px-3 py-2 text-sm text-gray-950 shadow-sm ring-1 ring-inset ring-gray-950/10 focus:ring-2 focus:ring-primary-600" placeholder="At least 8 characters" />
      {state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
      {state.saved && <p role="status" className="text-sm text-green-700">Student password updated.</p>}
      <button disabled={pending} className="rounded-lg bg-primary-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60">{pending ? "Saving…" : "Save password"}</button>
    </form>
  );
}
