"use client";

import { useActionState, type ReactNode } from "react";
import { CheckIcon } from "@heroicons/react/20/solid";
import {
  BanknotesIcon,
  BellIcon,
  BuildingLibraryIcon,
  BuildingStorefrontIcon,
  CalendarDaysIcon,
  CreditCardIcon,
  CurrencyRupeeIcon,
  EnvelopeIcon,
  GiftIcon,
  InboxIcon,
  LanguageIcon,
  MapIcon,
  PhoneIcon,
  PuzzlePieceIcon,
  ShareIcon,
  SwatchIcon,
  TruckIcon,
  GlobeAsiaAustraliaIcon,
  ChatBubbleLeftRightIcon,
  LockClosedIcon,
  UserIcon,
} from "@heroicons/react/24/outline";
import { saveSettingsTab } from "@/modules/settings/actions";
import type { SettingPage, SettingSection } from "@/modules/settings/fields";
import { Alert, Button, Card, Checkbox, Field, Input, PageHeader, Textarea, cx, type Crumb, type Icon } from "@/components/ui";
import { FormStatus } from "@/components/form-status";
import { ThemeColorFields } from "./theme-color-fields";

const ICONS: Record<string, Icon> = {
  store: BuildingStorefrontIcon,
  phone: PhoneIcon,
  swatch: SwatchIcon,
  share: ShareIcon,
  language: LanguageIcon,
  rupee: CurrencyRupeeIcon,
  puzzle: PuzzlePieceIcon,
  envelope: EnvelopeIcon,
  inbox: InboxIcon,
  bell: BellIcon,
  card: CreditCardIcon,
  bank: BuildingLibraryIcon,
  cash: BanknotesIcon,
  truck: TruckIcon,
  globe: GlobeAsiaAustraliaIcon,
  map: MapIcon,
  gift: GiftIcon,
  calendar: CalendarDaysIcon,
  chat: ChatBubbleLeftRightIcon,
  lock: LockClosedIcon,
  user: UserIcon,
};

type Props = {
  page: SettingPage;
  values: Record<string, unknown>;
  readOnly: boolean;
  breadcrumbs: Crumb[];
  /** wraps the form, e.g. the Settings sub-navigation */
  wrap?: (children: ReactNode) => ReactNode;
  /** extra buttons beside Save, e.g. "Send test email" */
  headerActions?: ReactNode;
  /** content for sections with a `slot`, e.g. the courier gateway list */
  slots?: Record<string, ReactNode>;
};

export function SettingsForm({ page, values, readOnly, breadcrumbs, wrap = (c) => c, headerActions, slots = {} }: Props) {
  const [state, action, pending] = useActionState(saveSettingsTab.bind(null, page.id), undefined);
  const errors = state?.errors ?? {};
  const sections = page.id === "enquiries"
    ? page.sections.map((section) => ({ ...section, fields: section.fields.filter((field) => !field.key.startsWith("wa_")) }))
    : page.sections;
  const main = sections.filter((s) => s.column !== "aside");
  const aside = sections.filter((s) => s.column === "aside");

  const renderSection = (section: SettingSection) => (
    <Card key={section.title} icon={ICONS[section.icon]} title={section.title} description={section.description}>
      {section.slot && slots[section.slot] && <div className={cx(section.fields.length > 0 && "mb-6")}>{slots[section.slot]}</div>}
      <div className={cx("grid gap-6", section.column !== "aside" && "sm:grid-cols-2", !section.fields.length && "hidden")}>
        {section.fields.map((f) => {
          const value = values[f.key];
          const error = errors[f.key];
          const wide = cx(!f.half && "sm:col-span-2");

          if (f.type === "bool") {
            return (
              <div key={f.key} className="sm:col-span-2">
                <Checkbox name={f.key} label={f.label} help={f.help} defaultChecked={Boolean(value)} />
              </div>
            );
          }
          if (f.type === "multi") {
            const selected = new Set(Array.isArray(value) ? (value as string[]) : []);
            return (
              <fieldset key={f.key} className={wide}>
                <legend className="mb-2 text-sm font-medium text-gray-950">{f.label}</legend>
                <div className="flex flex-wrap gap-5">
                  {f.options?.map((o) => (
                    <Checkbox key={o.value} name={f.key} value={o.value} label={o.label} defaultChecked={selected.has(o.value)} />
                  ))}
                </div>
              </fieldset>
            );
          }
          if (f.type === "select") {
            return (
              <Field key={f.key} label={f.label} htmlFor={f.key} help={f.help} error={error} className={wide}>
                <select id={f.key} name={f.key} defaultValue={String(value ?? "")} className="block w-full rounded-lg border-0 bg-white px-3 py-2.5 text-sm text-gray-950 ring-1 ring-inset ring-gray-950/15 focus:ring-2 focus:ring-primary-600">
                  {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </Field>
            );
          }
          return (
            <Field key={f.key} label={f.label} htmlFor={f.key} help={f.help} error={error} className={wide} required={f.key === "academy_name"}>
              {f.type === "textarea" ? (
                <Textarea id={f.key} name={f.key} rows={Math.min(10, Math.max(3, String(value ?? "").split(/\r?\n/).length + 1))} className="min-h-0" defaultValue={String(value ?? "")} placeholder={f.placeholder} />
              ) : f.type === "color" ? (
                <ThemeColorFields id={f.key} label={f.label} value={String(value ?? "")} fallback={String(values[`theme:${f.key}`] || "#000000")} />
              ) : (
                <Input
                  id={f.key}
                  name={f.key}
                  type={f.type === "number" || f.type === "optional-number" ? "number" : f.type === "email" ? "email" : "text"}
                  min={f.type.includes("number") ? 0 : undefined}
                  step={f.type.includes("number") ? "any" : undefined}
                  defaultValue={value === null || value === undefined ? "" : String(value)}
                  placeholder={f.placeholder}
                />
              )}
            </Field>
          );
        })}
      </div>
    </Card>
  );

  return (
    <>
      <PageHeader
        breadcrumbs={breadcrumbs}
        title={page.title}
        actions={
          !readOnly && (
            <>
              {headerActions}
              <Button type="submit" form="settings-form" icon={CheckIcon} disabled={pending}>
                {pending ? "Saving…" : "Save"}
              </Button>
            </>
          )
        }
      />
      {wrap(
        <form id="settings-form" action={action} className="space-y-6">
          {readOnly && <Alert tone="amber">You can view these settings but not change them.</Alert>}
          <FormStatus state={state} />
          <fieldset disabled={readOnly || pending} className={cx("grid gap-6", aside.length > 0 && "xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start")}>
            <div className="min-w-0 space-y-6">{main.map(renderSection)}</div>
            {aside.length > 0 && <div className="space-y-6">{aside.map(renderSection)}</div>}
          </fieldset>
        </form>,
      )}
    </>
  );
}
