import type { FormState } from "@/modules/team/schemas";
import { Alert } from "./ui";

/** Shows the success or error message returned by a form's Server Action. */
export function FormStatus({ state }: { state: FormState }) {
  if (state?.ok) return <Alert tone="green">{state.ok}</Alert>;
  if (state?.error) return <Alert>{state.error}</Alert>;
  if (state?.errors && Object.keys(state.errors).length) return <Alert>Please fix the highlighted fields.</Alert>;
  return null;
}
