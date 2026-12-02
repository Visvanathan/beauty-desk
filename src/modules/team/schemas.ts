import * as z from "zod";

/** Result of an admin form Server Action. */
export type FormState = { ok?: string; error?: string; errors?: Record<string, string[] | undefined> } | undefined;

export const passwordRule = z
  .string()
  .min(8, "At least 8 characters")
  .max(100)
  .regex(/[a-zA-Z]/, "Include at least one letter")
  .regex(/[0-9]/, "Include at least one number");
