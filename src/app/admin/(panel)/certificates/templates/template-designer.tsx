"use client";

import { useActionState, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { PhotoIcon, SwatchIcon } from "@heroicons/react/24/outline";
import { saveTemplate } from "@/modules/certificates/actions";
import { DEFAULT_FIELDS, FIELD_KEYS, type FieldKey, type TemplateField } from "@/modules/certificates/rules";
import { CertificateSheet } from "@/components/certificates/certificate-sheet";
import { Button, Card, Checkbox, Field, Input, Select, cx } from "@/components/ui";
import { FormStatus } from "@/components/form-status";

type Template = { id: number; name: string; orientation: "LANDSCAPE" | "PORTRAIT"; background: string | null; founderSignature: string | null; isDefault: boolean; fields: TemplateField[] };

const fileClass = "block w-full text-sm text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-gray-100 file:px-3 file:py-2 file:text-sm file:font-semibold";
const ALL_KEYS = Object.keys(FIELD_KEYS) as FieldKey[];

/**
 * Certificate template designer (docs/modules/01-academy-management.md § 9 Templates): upload an A4
 * background, switch fields on, drag them into place and set font, size, colour and alignment.
 * The preview uses sample data and the same renderer as the printed certificate.
 */
export function TemplateDesigner({ template, readOnly }: { template?: Template; readOnly?: boolean }) {
  const [state, action, pending] = useActionState(saveTemplate.bind(null, template?.id ?? null), undefined);
  const [fields, setFields] = useState<TemplateField[]>(template?.fields ?? DEFAULT_FIELDS);
  const [orientation, setOrientation] = useState<Template["orientation"]>(template?.orientation ?? "LANDSCAPE");
  const [background, setBackground] = useState<string | null>(template?.background ?? null);
  const [signature, setSignature] = useState<string | null>(template?.founderSignature ?? null);
  const [selected, setSelected] = useState<FieldKey | null>("student_name");
  const sheet = useRef<HTMLDivElement>(null);
  const drag = useRef<{ key: FieldKey; dx: number; dy: number } | null>(null);

  const sel = fields.find((f) => f.key === selected) ?? null;
  const update = (key: FieldKey, patch: Partial<TemplateField>) => setFields((fs) => fs.map((f) => (f.key === key ? { ...f, ...patch } : f)));
  const toggle = (key: FieldKey, on: boolean) => {
    if (on) {
      const base = DEFAULT_FIELDS.find((f) => f.key === key) ?? { key, x: 50, y: 50, size: 1.4, width: 12, color: "#1f2937", align: "center" as const, font: "sans" as const, bold: false };
      setFields((fs) => [...fs, base]);
      setSelected(key);
    } else {
      setFields((fs) => fs.filter((f) => f.key !== key));
      if (selected === key) setSelected(null);
    }
  };

  const pos = (e: ReactPointerEvent | PointerEvent) => {
    const r = sheet.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 };
  };
  const onDown = (key: FieldKey) => (e: ReactPointerEvent<HTMLDivElement>) => {
    if (readOnly) return;
    e.preventDefault();
    setSelected(key);
    const f = fields.find((x) => x.key === key)!;
    const p = pos(e);
    drag.current = { key, dx: p.x - f.x, dy: p.y - f.y };
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const p = pos(e);
    const clamp = (n: number) => Math.round(Math.min(100, Math.max(0, n)) * 10) / 10;
    update(drag.current.key, { x: clamp(p.x - drag.current.dx), y: clamp(p.y - drag.current.dy) });
  };
  const onUp = () => (drag.current = null);

  const samples: Partial<Record<FieldKey, string>> = Object.fromEntries(ALL_KEYS.map((k) => [k, FIELD_KEYS[k].sample]));
  samples.founder_signature = signature ?? "";

  return (
    <form action={action} className="space-y-6">
      <FormStatus state={state} />
      <input type="hidden" name="fields" value={JSON.stringify(fields)} />
      <input type="hidden" name="orientation" value={orientation} />
      <div className="grid gap-6 xl:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-4">
          <div ref={sheet} className="mx-auto select-none shadow-lg ring-1 ring-gray-950/10" style={{ maxWidth: orientation === "LANDSCAPE" ? "100%" : "34rem", touchAction: "none" }} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onUp}>
            <CertificateSheet
              background={background}
              orientation={orientation}
              fields={fields}
              values={samples}
              renderField={(f, content) => (
                <div
                  onPointerDown={onDown(f.key)}
                  className={cx("rounded px-1 outline-dashed outline-1", readOnly ? "" : "cursor-move", selected === f.key ? "outline-primary-500 bg-primary-500/5" : "outline-transparent hover:outline-gray-400")}
                  title={FIELD_KEYS[f.key].label}
                >
                  {content ?? (
                    <span className="grid place-items-center rounded border border-dashed border-gray-400 bg-white/60 text-[1cqw] text-gray-500" style={{ width: `${f.width}cqw`, height: `${f.width * 0.45}cqw` }}>
                      {FIELD_KEYS[f.key].label}
                    </span>
                  )}
                </div>
              )}
            />
          </div>
          <p className="text-center text-xs text-gray-500">Drag a field to move it. Sample data is shown; each certificate prints the student&apos;s own.</p>
        </div>

        <div className="space-y-6">
          <Card icon={SwatchIcon} title="Template">
            <div className="space-y-4">
              <Field label="Name" htmlFor="name" error={state?.errors?.name?.[0]}>
                <Input id="name" name="name" defaultValue={template?.name ?? ""} placeholder="e.g. Classic gold" required disabled={readOnly} />
              </Field>
              <Field label="Page" htmlFor="orient">
                <Select id="orient" value={orientation} onChange={(e) => setOrientation(e.target.value as Template["orientation"])} disabled={readOnly}>
                  <option value="LANDSCAPE">A4 landscape</option>
                  <option value="PORTRAIT">A4 portrait</option>
                </Select>
              </Field>
              <Field label="Background" htmlFor="background" help="A4 image, 3508 × 2480 px for landscape. JPG or PNG, up to 8 MB.">
                <input id="background" name="background" type="file" accept="image/jpeg,image/png,image/webp" className={fileClass} disabled={readOnly} onChange={(e) => { const f = e.target.files?.[0]; if (f) setBackground(URL.createObjectURL(f)); }} />
              </Field>
              {template?.background && <Checkbox name="remove-background" label="Remove the background" onChange={(e) => setBackground(e.target.checked ? null : template.background)} disabled={readOnly} />}
              <Field label="Founder signature" htmlFor="founderSignature" help="A transparent PNG works best.">
                <input id="founderSignature" name="founderSignature" type="file" accept="image/png,image/jpeg,image/webp" className={fileClass} disabled={readOnly} onChange={(e) => { const f = e.target.files?.[0]; if (f) setSignature(URL.createObjectURL(f)); }} />
              </Field>
              {template?.founderSignature && <Checkbox name="remove-founderSignature" label="Remove the signature" onChange={(e) => setSignature(e.target.checked ? null : template.founderSignature)} disabled={readOnly} />}
              <Checkbox name="isDefault" label="Default template" help="Used by courses that don't choose one." defaultChecked={template?.isDefault ?? false} disabled={readOnly} />
            </div>
          </Card>

          <Card icon={PhotoIcon} title="Fields">
            <ul className="grid grid-cols-1 gap-1">
              {ALL_KEYS.map((k) => {
                const on = fields.some((f) => f.key === k);
                return (
                  <li key={k} className={cx("flex items-center justify-between rounded-lg px-2 py-1", selected === k && "bg-primary-50")}>
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={on} onChange={(e) => toggle(k, e.target.checked)} disabled={readOnly} className="size-4 rounded border-gray-300 text-primary-600" />
                      {FIELD_KEYS[k].label}
                    </label>
                    {on && <button type="button" onClick={() => setSelected(k)} className="text-xs font-semibold text-primary-600 hover:underline">Edit</button>}
                  </li>
                );
              })}
            </ul>
          </Card>

          {sel && (
            <Card title={FIELD_KEYS[sel.key].label}>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Across (%)" htmlFor="fx"><Input id="fx" type="number" step="0.5" min={0} max={100} value={sel.x} onChange={(e) => update(sel.key, { x: Number(e.target.value) })} disabled={readOnly} /></Field>
                <Field label="Down (%)" htmlFor="fy"><Input id="fy" type="number" step="0.5" min={0} max={100} value={sel.y} onChange={(e) => update(sel.key, { y: Number(e.target.value) })} disabled={readOnly} /></Field>
                {FIELD_KEYS[sel.key].kind === "image" ? (
                  <Field label="Width (%)" htmlFor="fw" className="col-span-2"><Input id="fw" type="number" step="0.5" min={3} max={60} value={sel.width} onChange={(e) => update(sel.key, { width: Number(e.target.value) })} disabled={readOnly} /></Field>
                ) : (
                  <>
                    <Field label="Size" htmlFor="fs"><Input id="fs" type="number" step="0.1" min={0.5} max={12} value={sel.size} onChange={(e) => update(sel.key, { size: Number(e.target.value) })} disabled={readOnly} /></Field>
                    <Field label="Colour" htmlFor="fc"><input id="fc" type="color" value={sel.color} onChange={(e) => update(sel.key, { color: e.target.value })} disabled={readOnly} className="h-9 w-full cursor-pointer rounded-lg ring-1 ring-gray-950/10" /></Field>
                    <Field label="Font" htmlFor="ff">
                      <Select id="ff" value={sel.font} onChange={(e) => update(sel.key, { font: e.target.value as TemplateField["font"] })} disabled={readOnly}>
                        <option value="serif">Serif</option>
                        <option value="sans">Sans</option>
                        <option value="script">Script</option>
                      </Select>
                    </Field>
                    <Field label="Align" htmlFor="fa">
                      <Select id="fa" value={sel.align} onChange={(e) => update(sel.key, { align: e.target.value as TemplateField["align"] })} disabled={readOnly}>
                        <option value="left">Left</option>
                        <option value="center">Centre</option>
                        <option value="right">Right</option>
                      </Select>
                    </Field>
                    <label className="col-span-2 flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={sel.bold} onChange={(e) => update(sel.key, { bold: e.target.checked })} disabled={readOnly} className="size-4 rounded border-gray-300 text-primary-600" />
                      Bold
                    </label>
                  </>
                )}
              </div>
            </Card>
          )}

          {!readOnly && <Button type="submit" disabled={pending} className="w-full">{pending ? "Saving…" : template ? "Save template" : "Create template"}</Button>}
        </div>
      </div>
    </form>
  );
}
