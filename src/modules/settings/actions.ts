"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/modules/team/access";
import type { FormState } from "@/modules/team/schemas";
import { findSettingPage, type SettingField } from "./fields";
import { saveSettings } from "./service";

const HEX = /^#[0-9a-fA-F]{6}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Turn one submitted form value into the stored setting value, or return an error message. */
function parseField(field: SettingField, form: FormData): { value?: unknown; error?: string } {
  const raw = form.get(field.key);
  const text = typeof raw === "string" ? raw.trim() : "";

  switch (field.type) {
    case "bool":
      return { value: raw === "on" };
    case "multi": {
      const allowed = new Set(field.options?.map((o) => o.value));
      return { value: form.getAll(field.key).map(String).filter((v) => allowed.has(v)) };
    }
    case "number": {
      const n = Number(text || 0);
      return Number.isFinite(n) && n >= 0 ? { value: n } : { error: "Enter a number of 0 or more" };
    }
    case "optional-number": {
      if (!text) return { value: null };
      const n = Number(text);
      return Number.isFinite(n) && n >= 0 ? { value: n } : { error: "Enter a number, or leave blank" };
    }
    case "color":
      return !text || HEX.test(text) ? { value: text } : { error: "Use a colour like #4f46e5, or leave blank for the theme colour" };
    case "email":
      return !text || EMAIL.test(text) ? { value: text } : { error: "Enter a valid email" };
    case "emails": {
      const list = text.split(/[,;\s]+/).filter(Boolean);
      const bad = list.find((a) => !EMAIL.test(a));
      return bad ? { error: `“${bad}” is not a valid email address` } : { value: list.join(", ") };
    }
    case "select":
      return field.options?.some((o) => o.value === text) ? { value: text } : { error: "Choose from the list" };
    case "url":
      if (!text) return { value: field.key === "logo" || field.key === "favicon" ? null : "" };
      return /^(https?:\/\/|\/)/.test(text) ? { value: text } : { error: "Start with https:// (or / for a file on this site)" };
    default:
      return { value: text.slice(0, field.type === "textarea" ? 5000 : 500) };
  }
}

export async function saveSettingsTab(tabId: string, _s: FormState, formData: FormData): Promise<FormState> {
  await requireStaff("settings.edit");
  const tab = findSettingPage(tabId);
  if (!tab) return { error: "Unknown settings page." };

  const values: Record<string, unknown> = {};
  const errors: Record<string, string[]> = {};

  for (const field of tab.sections.flatMap((s) => s.fields)) {
    const { value, error } = parseField(field, formData);
    if (error) errors[field.key] = [error];
    else values[field.key] = value;
  }

  if (tabId === "general" && !String(values.academy_name ?? "")) errors.academy_name = ["Enter the academy name"];
  if (Object.keys(errors).length) return { errors };

  await saveSettings(values);
  revalidatePath("/", "layout");
  return { ok: "Settings saved." };
}
