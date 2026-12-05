import { toNumber, type DecimalLike } from "@/lib/money";
import { PAID_VIA } from "@/modules/expenses/service";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui";

export type Option = { id: number; name: string };

/** Branch picker: "Whole academy" only for staff who see every branch. */
export function BranchSelect({ branches, value, allowAll }: { branches: Option[]; value?: number | null; allowAll: boolean }) {
  if (branches.length <= 1 && allowAll) return <input type="hidden" name="branchId" value={branches[0]?.id ?? ""} />;
  return (
    <Field label="Branch">
      <Select name="branchId" defaultValue={value ?? (allowAll ? "" : branches[0]?.id)}>
        {allowAll && <option value="">Whole academy</option>}
        {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
      </Select>
    </Field>
  );
}

type ExpenseValues = {
  date: Date;
  categoryId: number;
  branchId: number | null;
  amount: DecimalLike;
  gst: DecimalLike;
  paidVia: string | null;
  paidTo: string | null;
  billNo: string | null;
  notes: string | null;
  file: string | null;
};

export function ExpenseFields({ e, today, categories, branches, allowAll }: { e?: ExpenseValues; today: string; categories: Option[]; branches: Option[]; allowAll: boolean }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Date"><Input type="date" name="date" max={today} defaultValue={e ? e.date.toISOString().slice(0, 10) : today} required /></Field>
        <Field label="Category">
          <Select name="categoryId" defaultValue={e?.categoryId ?? ""} required>
            <option value="">Pick one</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
        <Field label="Amount (₹)" help="What was paid, GST included"><Input name="amount" type="number" step="0.01" min={0.01} defaultValue={e ? toNumber(e.amount) : ""} required /></Field>
        <Field label="GST in it (₹)" help="Blank if none"><Input name="gst" type="number" step="0.01" min={0} defaultValue={e && toNumber(e.gst) ? toNumber(e.gst) : ""} /></Field>
        <Field label="Paid to"><Input name="paidTo" maxLength={120} defaultValue={e?.paidTo ?? ""} placeholder="e.g. landlord, Meta, electricity board" /></Field>
        <Field label="Paid by">
          <Select name="paidVia" defaultValue={e?.paidVia ?? ""}>
            <option value="">—</option>
            {Object.entries(PAID_VIA).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </Select>
        </Field>
        <Field label="Bill number"><Input name="billNo" maxLength={60} defaultValue={e?.billNo ?? ""} /></Field>
        <BranchSelect branches={branches} value={e?.branchId} allowAll={allowAll} />
      </div>
      <Field label="Bill photo or PDF" help={e?.file ? "A bill is attached. Choose a file to replace it." : "Up to 8 MB. Only staff can open it."}>
        <Input type="file" name="file" accept="image/jpeg,image/png,image/webp,application/pdf" />
      </Field>
      {e?.file && <Checkbox name="removeFile" label="Remove the attached bill" />}
      <Field label="Notes"><Textarea name="notes" rows={2} maxLength={500} defaultValue={e?.notes ?? ""} /></Field>
    </div>
  );
}
