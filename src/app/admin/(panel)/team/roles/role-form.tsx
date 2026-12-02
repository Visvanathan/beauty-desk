"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import {
  BanknotesIcon,
  BookOpenIcon,
  CalendarDaysIcon,
  ChartBarIcon,
  ChartPieIcon,
  ChatBubbleLeftRightIcon,
  ClipboardDocumentCheckIcon,
  Cog6ToothIcon,
  CubeIcon,
  DocumentCheckIcon,
  FunnelIcon,
  IdentificationIcon,
  KeyIcon,
  MegaphoneIcon,
  PlayCircleIcon,
  ReceiptPercentIcon,
  ScissorsIcon,
  ShieldCheckIcon,
  SparklesIcon,
  UserGroupIcon,
  UserPlusIcon,
} from "@heroicons/react/24/outline";
import { CheckBadgeIcon, EyeIcon, XMarkIcon } from "@heroicons/react/20/solid";
import { saveRole } from "@/modules/team/team-actions";
import { ABILITIES, ALL_PERMISSIONS, SECTIONS, type Ability, type SectionKey } from "@/modules/team/permissions";
import { Button, ButtonLink, Card, Checkbox, Field, Input, cx, type Icon } from "@/components/ui";
import { FormStatus } from "@/components/form-status";

const SECTION_ICONS: Record<SectionKey, Icon> = {
  dashboard: ChartPieIcon,
  enquiries: FunnelIcon,
  admissions: UserPlusIcon,
  students: IdentificationIcon,
  courses: BookOpenIcon,
  batches: CalendarDaysIcon,
  attendance: ClipboardDocumentCheckIcon,
  fees: BanknotesIcon,
  certificates: DocumentCheckIcon,
  learning: PlayCircleIcon,
  parlour: ScissorsIcon,
  inventory: CubeIcon,
  expenses: ReceiptPercentIcon,
  reports: ChartBarIcon,
  instagram: ChatBubbleLeftRightIcon,
  whatsapp: MegaphoneIcon,
  settings: Cog6ToothIcon,
  ai: SparklesIcon,
  team: UserGroupIcon,
};

const KEYS = Object.keys(SECTIONS) as SectionKey[];
const abilitiesOf = (s: SectionKey) => Object.keys(SECTIONS[s].abilities) as Ability[];

type RoleData = { id: number; name: string; permissions: string[]; maxDiscountPercent: number; allBranches: boolean; ownRecordsOnly: boolean };

export function RoleForm({ role, people = [] }: { role?: RoleData; people?: string[] }) {
  const [state, action, pending] = useActionState(saveRole.bind(null, role?.id ?? null), undefined);
  const [granted, setGranted] = useState<Set<string>>(new Set(role?.permissions ?? []));

  /** Tick or untick one box. Edit / Delete also turn on View; removing View removes the rest. */
  function toggle(section: SectionKey, ability: Ability, on: boolean) {
    setGranted((prev) => {
      const next = new Set(prev);
      const p = `${section}.${ability}`;
      if (on) {
        next.add(p);
        if (ability !== "view") next.add(`${section}.view`);
      } else {
        next.delete(p);
        if (ability === "view") abilitiesOf(section).forEach((a) => next.delete(`${section}.${a}`));
      }
      return next;
    });
  }

  const rowState = (s: SectionKey) => {
    const n = abilitiesOf(s).filter((a) => granted.has(`${s}.${a}`)).length;
    return n === 0 ? "None" : n === abilitiesOf(s).length ? "All" : "Some";
  };
  const setRow = (s: SectionKey, on: boolean) =>
    setGranted((prev) => {
      const next = new Set(prev);
      abilitiesOf(s).forEach((a) => (on ? next.add(`${s}.${a}`) : next.delete(`${s}.${a}`)));
      return next;
    });

  const summary = (s: SectionKey) => {
    if (!granted.has(`${s}.view`)) return "Hidden";
    const st = rowState(s);
    return st === "All" ? "Full" : abilitiesOf(s).length > 1 && granted.has(`${s}.edit`) ? "Edit" : "View";
  };

  return (
    <form action={action}>
      <div className="mb-6"><FormStatus state={state} /></div>
      {[...granted].map((p) => (
        <input key={p} type="hidden" name="permissions" value={p} />
      ))}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start">
        <div className="min-w-0 space-y-6">
          <Card icon={ShieldCheckIcon} title="Role" description={'A name your team will recognise, like "Counter staff" or "Packing".'}>
            <Field label="Role name" htmlFor="name" error={state?.errors?.name} required>
              <Input id="name" name="name" defaultValue={role?.name} required placeholder="Front desk" />
            </Field>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field label="Highest discount without approval (%)" htmlFor="maxDiscountPercent" error={state?.errors?.maxDiscountPercent} help="Bigger discounts go to an Owner or Manager to approve.">
                <Input id="maxDiscountPercent" name="maxDiscountPercent" type="number" min={0} max={100} defaultValue={role?.maxDiscountPercent ?? 0} />
              </Field>
            </div>
            <div className="mt-5 space-y-3">
              <Checkbox name="allBranches" label="Sees every branch" help="Otherwise only the branches ticked on each staff member." defaultChecked={role?.allBranches ?? false} />
              <Checkbox name="ownRecordsOnly" label="Sees only their own records" help="Trainers see their own batches, counsellors their own enquiries, stylists their own appointments." defaultChecked={role?.ownRecordsOnly ?? false} />
            </div>
          </Card>

          <Card icon={KeyIcon} title="What this role can do" description="Edit and Delete also turn on View. A section without View is hidden from the menu.">
            <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
              <span className="text-gray-500">Quick set:</span>
              <button type="button" onClick={() => setGranted(new Set(ALL_PERMISSIONS))} className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 font-medium shadow-sm ring-1 ring-gray-950/10 hover:bg-gray-50">
                <CheckBadgeIcon className="size-4" /> Everything
              </button>
              <button type="button" onClick={() => setGranted(new Set(KEYS.map((s) => `${s}.view`)))} className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 font-medium shadow-sm ring-1 ring-gray-950/10 hover:bg-gray-50">
                <EyeIcon className="size-4" /> View only
              </button>
              <button type="button" onClick={() => setGranted(new Set())} className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 font-medium shadow-sm ring-1 ring-gray-950/10 hover:bg-gray-50">
                <XMarkIcon className="size-4" /> Clear
              </button>
            </div>
            <div className="overflow-x-auto rounded-xl ring-1 ring-gray-950/5">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-xs font-semibold uppercase tracking-wide text-gray-700">
                  <tr>
                    <th className="px-4 py-3 text-left">Section</th>
                    {(Object.keys(ABILITIES) as Ability[]).map((a) => (
                      <th key={a} className="px-4 py-3 text-center">{ABILITIES[a]}</th>
                    ))}
                    <th className="px-4 py-3 text-center">All</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {KEYS.map((key) => {
                    const section = SECTIONS[key];
                    const abilities = section.abilities as Partial<Record<Ability, string | null>>;
                    const IconCmp = SECTION_ICONS[key];
                    const st = rowState(key);
                    return (
                      <tr key={key}>
                        <td className="px-4 py-4">
                          <div className="flex items-center gap-3">
                            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-gray-100 text-gray-500"><IconCmp className="size-5" /></span>
                            <div className="min-w-0 max-w-[12rem]">
                              <p className="font-semibold text-gray-950">{section.label}</p>
                              <p className="text-xs text-gray-500">{section.help}</p>
                            </div>
                          </div>
                        </td>
                        {(Object.keys(ABILITIES) as Ability[]).map((a) => (
                          <td key={a} className="px-4 py-4 text-center align-middle">
                            {a in abilities ? (
                              <label className="inline-flex cursor-pointer flex-col items-center gap-1">
                                <input
                                  type="checkbox"
                                  className="size-5 rounded accent-primary-600"
                                  checked={granted.has(`${key}.${a}`)}
                                  onChange={(e) => toggle(key, a, e.target.checked)}
                                  aria-label={`${section.label}: ${ABILITIES[a]}`}
                                />
                                {abilities[a] && <span className="max-w-28 text-xs text-gray-500">{abilities[a]}</span>}
                              </label>
                            ) : (
                              <span className="text-gray-300">—</span>
                            )}
                          </td>
                        ))}
                        <td className="px-4 py-4 text-center">
                          <button
                            type="button"
                            onClick={() => setRow(key, st !== "All")}
                            className={cx(
                              "rounded-full px-3 py-1 text-xs font-semibold ring-1",
                              st === "All" ? "bg-primary-50 text-primary-700 ring-primary-600/20" : st === "Some" ? "bg-amber-50 text-amber-700 ring-amber-600/20" : "bg-white text-gray-600 ring-gray-950/10",
                            )}
                          >
                            {st}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>

        <aside className="lg:sticky lg:top-24">
          <Card icon={ChartPieIcon} title="Summary">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-gray-700">
              <span>Access</span>
              <span className="normal-case tracking-normal text-gray-500"><b className="text-gray-950">{granted.size}</b> of {ALL_PERMISSIONS.length}</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100">
              <div className="h-full rounded-full bg-primary-500 transition-all" style={{ width: `${(granted.size / ALL_PERMISSIONS.length) * 100}%` }} />
            </div>
            <ul className="mt-4 space-y-1.5 text-sm">
              {KEYS.map((key) => {
                const s = summary(key);
                return (
                  <li key={key} className="flex items-center justify-between">
                    <span className={cx("flex items-center gap-2", s === "Hidden" ? "text-gray-400" : "text-gray-700")}>
                      <span className={cx("size-1.5 rounded-full", s === "Hidden" ? "bg-gray-300" : s === "Full" ? "bg-primary-500" : s === "Edit" ? "bg-sky-500" : "bg-emerald-500")} />
                      {SECTIONS[key].label}
                    </span>
                    <span className={cx("text-xs", s === "Hidden" ? "text-gray-400" : "font-medium text-gray-700")}>{s}</span>
                  </li>
                );
              })}
            </ul>
            <div className="mt-5 border-t border-gray-200 pt-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-700">People with this role</p>
              {people.length ? (
                <p className="mt-2 text-sm text-gray-600">{people.join(", ")}</p>
              ) : (
                <p className="mt-2 text-sm text-gray-600">
                  After saving, give this role to someone in <Link href="/admin/team/users" className="text-primary-600 hover:underline">Admin users</Link>.
                </p>
              )}
            </div>
          </Card>
        </aside>
      </div>

      <div className="mt-8 flex gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : role ? "Save changes" : "Create"}</Button>
        <ButtonLink href="/admin/team/roles" variant="secondary">Cancel</ButtonLink>
      </div>
    </form>
  );
}
