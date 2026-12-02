"use client";

import { useActionState } from "react";
import { CheckIcon } from "@heroicons/react/20/solid";
import { saveLead } from "@/modules/crm/actions";
import { EVENT_TYPES, TEMPERATURES, TIMINGS } from "@/modules/crm/labels";
import { Button, Card, Checkbox, Field, Input, Select } from "@/components/ui";
import { FormStatus } from "@/components/form-status";

type Option = { id: number; name: string };

export type LeadDetails = {
  name: string;
  phone: string;
  altPhone: string;
  email: string;
  city: string;
  branchId: number | null;
  sourceId: number;
  subSource: string;
  referrerName: string;
  preferredMode: string;
  preferredTiming: string;
  budget: string;
  startWhen: string;
  temperature: string;
  tags: string;
  courseIds: number[];
  nextFollowUpAt: string;
  /** bridal and event leads only */
  bridal?: { eventDate: string; eventType: string; eventPlace: string; peopleCount: string; quoteAmount: string; advanceAmount: string };
};

export function LeadDetailsForm({ leadId, lead, open, sources, courses, branches }: { leadId: number; lead: LeadDetails; open: boolean; sources: Option[]; courses: Option[]; branches: Option[] }) {
  const [state, action, pending] = useActionState(saveLead.bind(null, leadId), undefined);
  const e = state?.errors;
  return (
    <Card title="Edit details">
      <form action={action} className="space-y-6">
        <FormStatus state={state} />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Name" htmlFor="name" error={e?.name} required>
            <Input id="name" name="name" defaultValue={lead.name} required />
          </Field>
          <Field label="Phone (WhatsApp)" htmlFor="phone" error={e?.phone} required>
            <Input id="phone" name="phone" type="tel" defaultValue={lead.phone} required />
          </Field>
          <Field label="Second number" htmlFor="altPhone" error={e?.altPhone}>
            <Input id="altPhone" name="altPhone" type="tel" defaultValue={lead.altPhone} />
          </Field>
          <Field label="Email" htmlFor="email" error={e?.email}>
            <Input id="email" name="email" type="email" defaultValue={lead.email} />
          </Field>
          <Field label="City / area" htmlFor="city">
            <Input id="city" name="city" defaultValue={lead.city} />
          </Field>
          {branches.length > 1 ? (
            <Field label="Branch" htmlFor="branchId">
              <Select id="branchId" name="branchId" defaultValue={lead.branchId ?? ""}>
                <option value="">Any</option>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </Select>
            </Field>
          ) : (
            <input type="hidden" name="branchId" value={lead.branchId ?? ""} />
          )}
        </div>

        {lead.bridal ? (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Event date" htmlFor="eventDate">
              <Input id="eventDate" name="eventDate" type="date" defaultValue={lead.bridal.eventDate} />
            </Field>
            <Field label="Occasion" htmlFor="eventType">
              <Select id="eventType" name="eventType" defaultValue={lead.bridal.eventType}>
                <option value="">Not asked</option>
                {[...new Set([...EVENT_TYPES, ...(lead.bridal.eventType ? [lead.bridal.eventType] : [])])].map((t) => <option key={t}>{t}</option>)}
              </Select>
            </Field>
            <Field label="Venue / place" htmlFor="eventPlace">
              <Input id="eventPlace" name="eventPlace" defaultValue={lead.bridal.eventPlace} placeholder="Hall, city, or at the parlour" />
            </Field>
            <Field label="People to get ready" htmlFor="peopleCount" error={e?.peopleCount}>
              <Input id="peopleCount" name="peopleCount" type="number" min={1} defaultValue={lead.bridal.peopleCount} />
            </Field>
            <Field label="Quote (₹)" htmlFor="quoteAmount" error={e?.quoteAmount}>
              <Input id="quoteAmount" name="quoteAmount" type="number" min={0} step={100} defaultValue={lead.bridal.quoteAmount} />
            </Field>
            <Field label="Advance received (₹)" htmlFor="advanceAmount" error={e?.advanceAmount}>
              <Input id="advanceAmount" name="advanceAmount" type="number" min={0} step={100} defaultValue={lead.bridal.advanceAmount} />
            </Field>
          </div>
        ) : (
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-gray-950">Courses interested in</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {courses.map((c) => (
              <Checkbox key={c.id} name="courseIds" value={c.id} label={c.name} defaultChecked={lead.courseIds.includes(c.id)} />
            ))}
          </div>
        </fieldset>
        )}

        <div className="grid gap-5 sm:grid-cols-2">
          {!lead.bridal && (
          <>
          <Field label="Mode" htmlFor="preferredMode">
            <Select id="preferredMode" name="preferredMode" defaultValue={lead.preferredMode}>
              <option value="">Not asked</option>
              <option value="OFFLINE">Classroom</option>
              <option value="ONLINE">Online</option>
              <option value="HYBRID">Hybrid</option>
            </Select>
          </Field>
          <Field label="Batch timing" htmlFor="preferredTiming">
            <Select id="preferredTiming" name="preferredTiming" defaultValue={lead.preferredTiming}>
              <option value="">Not asked</option>
              {[...new Set([...TIMINGS, ...(lead.preferredTiming ? [lead.preferredTiming] : [])])].map((t) => <option key={t}>{t}</option>)}
            </Select>
          </Field>
          </>
          )}
          <Field label="Budget (₹)" htmlFor="budget" error={e?.budget}>
            <Input id="budget" name="budget" type="number" min={0} step={500} defaultValue={lead.budget} />
          </Field>
          <Field label="Wants to start" htmlFor="startWhen">
            <Input id="startWhen" name="startWhen" defaultValue={lead.startWhen} placeholder="e.g. After exams, January" />
          </Field>
          <Field label="Temperature" htmlFor="temperature">
            <Select id="temperature" name="temperature" defaultValue={lead.temperature}>
              <option value="">Not set</option>
              {Object.entries(TEMPERATURES).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}
            </Select>
          </Field>
          {open && (
            <Field label="Next follow-up" htmlFor="nextFollowUpAt" error={e?.nextFollowUpAt} required>
              <Input id="nextFollowUpAt" name="nextFollowUpAt" type="datetime-local" defaultValue={lead.nextFollowUpAt} required />
            </Field>
          )}
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Source" htmlFor="sourceId" error={e?.sourceId} required>
            <Select id="sourceId" name="sourceId" defaultValue={lead.sourceId}>
              {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
          <Field label="Campaign / poster / event" htmlFor="subSource">
            <Input id="subSource" name="subSource" defaultValue={lead.subSource} />
          </Field>
          <Field label="Referred by" htmlFor="referrerName">
            <Input id="referrerName" name="referrerName" defaultValue={lead.referrerName} />
          </Field>
          <Field label="Tags" htmlFor="tags" help="Comma separated">
            <Input id="tags" name="tags" defaultValue={lead.tags} placeholder="e.g. college student, bride-to-be" />
          </Field>
        </div>

        <div className="flex justify-end">
          <Button type="submit" icon={CheckIcon} disabled={pending}>{pending ? "Saving…" : "Save details"}</Button>
        </div>
      </form>
    </Card>
  );
}
