"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import {
  ArrowsRightLeftIcon,
  ChatBubbleLeftEllipsisIcon,
  CheckIcon,
  ClipboardDocumentListIcon,
  PhoneIcon,
  PlusIcon,
  TrashIcon,
  UserIcon,
} from "@heroicons/react/24/outline";
import { addNote, addTask, assignLeads, changeStage, deleteLead, logCall, mergeLead, quickAddLead, setCounsellorAway, toggleTask } from "@/modules/crm/actions";
import { CALL_OUTCOMES, EVENT_TYPES, PIPELINES, TEMPERATURES, type Pipeline } from "@/modules/crm/labels";
import { QUICK_PICKS } from "@/modules/crm/rules";
import { ActionModal, showToast } from "@/components/admin/action-modal";
import { Button, Field, Input, Select, Textarea, cx } from "@/components/ui";

export type Option = { id: number; name: string };
export type StageOption = { id: number; name: string; isWon: boolean; isLost: boolean; asksVisit: boolean };

// ───────────── Follow-up picker ─────────────

/** Quick picks (in 2 hours, tomorrow, 3 days, next week) or a custom date and time. */
export function FollowUpPicker({ defaultValue, label = "Next follow-up", required = true, defaultPick }: { defaultValue?: string; label?: string; required?: boolean; defaultPick?: string }) {
  const [pick, setPick] = useState(defaultPick ?? (defaultValue ? "custom" : "tomorrow"));
  return (
    <Field label={label} required={required}>
      <div className="flex flex-wrap gap-2">
        {[...Object.entries(QUICK_PICKS), ["custom", "Pick a time"]].map(([value, text]) => (
          <label key={value} className={cx("cursor-pointer rounded-lg px-3 py-1.5 text-sm font-medium ring-1 ring-inset", pick === value ? "bg-primary-50 text-primary-700 ring-primary-600/30" : "bg-white text-gray-700 ring-gray-950/10 hover:bg-gray-50")}>
            <input type="radio" name="followUpPick" value={value} checked={pick === value} onChange={() => setPick(value)} className="sr-only" />
            {text}
          </label>
        ))}
      </div>
      {pick === "custom" && <Input type="datetime-local" name="nextFollowUpAt" defaultValue={defaultValue} className="mt-2" required={required} />}
    </Field>
  );
}

// ───────────── Stage fields (stage change, board drop, log call) ─────────────

export function StageFields({
  stages,
  lostReasons,
  currentStageId,
  initialStageId,
  allowSame,
  allowWon,
}: {
  stages: StageOption[];
  lostReasons: string[];
  currentStageId: number;
  initialStageId?: number;
  /** the log-call form lets the stage stay as it is */
  allowSame?: boolean;
  /** the bridal pipeline: Done is picked by hand */
  allowWon?: boolean;
}) {
  const [stageId, setStageId] = useState(initialStageId ?? currentStageId);
  const stage = stages.find((s) => s.id === stageId);
  const changing = stageId !== currentStageId;
  return (
    <>
      <Field label={allowSame ? "Stage" : "Move to"} htmlFor="stageId">
        <Select id="stageId" name="stageId" value={stageId} onChange={(e) => setStageId(Number(e.target.value))}>
          {stages
            .filter((s) => allowWon || !s.isWon)
            .map((s) => (
              <option key={s.id} value={s.id} disabled={!allowSame && s.id === currentStageId}>
                {s.name}
                {s.id === currentStageId ? " (now)" : ""}
              </option>
            ))}
        </Select>
      </Field>
      {changing && stage?.isLost && (
        <>
          <Field label="Why was it lost?" htmlFor="lostReason" required>
            <Select id="lostReason" name="lostReason" required defaultValue="">
              <option value="" disabled>Choose a reason</option>
              {lostReasons.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </Select>
          </Field>
          <Field label="Try again on (optional)" htmlFor="retryOn" help="Brings it back as a follow-up on that day.">
            <Input id="retryOn" name="retryOn" type="date" />
          </Field>
        </>
      )}
      {changing && stage?.asksVisit && (
        <Field label="Visit / demo date and time" htmlFor="visitAt" required>
          <Input id="visitAt" name="visitAt" type="datetime-local" required />
        </Field>
      )}
      {changing && stage && !stage.isLost && !stage.isWon && !stage.asksVisit && !allowSame && <FollowUpPicker />}
      {changing && stage?.asksVisit && !allowSame && <p className="text-xs text-gray-500">The visit time becomes the next follow-up.</p>}
    </>
  );
}

export function ChangeStageButton({ leadId, stages, lostReasons, currentStageId, allowWon }: { leadId: number; stages: StageOption[]; lostReasons: string[]; currentStageId: number; allowWon?: boolean }) {
  return (
    <ActionModal label="Change stage" icon={<ArrowsRightLeftIcon />} title="Change stage" submitLabel="Save" action={changeStage.bind(null, leadId)}>
      <StageFields stages={stages} lostReasons={lostReasons} currentStageId={currentStageId} allowWon={allowWon} />
      <Field label="Note (optional)" htmlFor="stage-note">
        <Textarea id="stage-note" name="note" rows={2} className="min-h-0" />
      </Field>
    </ActionModal>
  );
}

// ───────────── Log a call ─────────────

export function LogCallButton({
  lead,
  stages,
  lostReasons,
  iconOnly,
  allowWon,
}: {
  lead: { id: number; name: string; stageId: number; temperature: string | null; nextStageId?: number };
  stages: StageOption[];
  lostReasons: string[];
  iconOnly?: boolean;
  allowWon?: boolean;
}) {
  const current = stages.find((s) => s.id === lead.stageId);
  return (
    <ActionModal
      label="Log call"
      icon={<PhoneIcon />}
      iconOnly={iconOnly}
      variant={iconOnly ? "secondary" : "primary"}
      title={`Call with ${lead.name}`}
      description="How did it go, and when is the next follow-up?"
      submitLabel="Save call"
      action={logCall.bind(null, lead.id)}
    >
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-gray-950">Outcome<sup className="text-red-600">*</sup></legend>
        <div className="grid grid-cols-2 gap-2">
          {Object.entries(CALL_OUTCOMES).map(([value, text], i) => (
            <label key={value} className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm ring-1 ring-gray-950/10 has-checked:bg-primary-50 has-checked:ring-primary-600/40">
              <input type="radio" name="outcome" value={value} defaultChecked={i === 0} className="accent-primary-600" />
              {text}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Notes" htmlFor="call-note">
        <Textarea id="call-note" name="note" rows={3} className="min-h-0" placeholder="What did they say?" />
      </Field>
      {!current?.isWon && <StageFields stages={stages} lostReasons={lostReasons} currentStageId={lead.stageId} initialStageId={lead.nextStageId} allowSame allowWon={allowWon} />}
      {!current?.isWon && <FollowUpPicker required={!current?.isLost} label={current?.isLost ? "Next follow-up (optional)" : "Next follow-up"} />}
      <Field label="Temperature" htmlFor="temperature">
        <Select id="temperature" name="temperature" defaultValue={lead.temperature ?? ""}>
          <option value="">Not set</option>
          {Object.entries(TEMPERATURES).map(([k, t]) => (
            <option key={k} value={k}>{t.label}</option>
          ))}
        </Select>
      </Field>
    </ActionModal>
  );
}

// ───────────── Quick add ─────────────

export function QuickAddButton({
  sources,
  courses,
  staff,
  canAssign,
  label = "Add enquiry",
  bridalOn,
  defaultType = "ACADEMY",
}: {
  sources: Option[];
  courses: Option[];
  staff: Option[];
  canAssign: boolean;
  label?: string;
  /** offer "Bridal & events" next to course enquiries */
  bridalOn?: boolean;
  defaultType?: Pipeline;
}) {
  const [type, setType] = useState<Pipeline>(defaultType);
  return (
    <ActionModal label={label} icon={<PlusIcon />} variant="primary" title="Add an enquiry" description="Phone first: if this number already enquired, you'll go to that lead." submitLabel="Add" action={quickAddLead}>
      <Field label="Phone" htmlFor="qa-phone" required>
        <Input id="qa-phone" name="phone" type="tel" placeholder="98400 12345" required autoFocus />
      </Field>
      <Field label="Name" htmlFor="qa-name" required>
        <Input id="qa-name" name="name" required />
      </Field>
      {bridalOn ? (
        <fieldset className="flex flex-wrap gap-2">
          <legend className="sr-only">Kind of enquiry</legend>
          {(Object.keys(PIPELINES) as Pipeline[]).map((p) => (
            <label key={p} className={cx("cursor-pointer rounded-lg px-3 py-1.5 text-sm font-medium ring-1 ring-inset", type === p ? "bg-primary-50 text-primary-700 ring-primary-600/30" : "bg-white text-gray-700 ring-gray-950/10 hover:bg-gray-50")}>
              <input type="radio" name="type" value={p} checked={type === p} onChange={() => setType(p)} className="sr-only" />
              {PIPELINES[p].label}
            </label>
          ))}
        </fieldset>
      ) : (
        <input type="hidden" name="type" value="ACADEMY" />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Source" htmlFor="qa-source" required>
          <Select id="qa-source" name="sourceId" required defaultValue={sources.find((s) => /phone|walk/i.test(s.name))?.id}>
            {sources.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </Select>
        </Field>
        {type === "PARLOUR" ? (
          <Field label="Occasion" htmlFor="qa-event-type">
            <Select id="qa-event-type" name="eventType" defaultValue={EVENT_TYPES[0]}>
              {EVENT_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </Select>
          </Field>
        ) : (
          <Field label="Course" htmlFor="qa-course">
            <Select id="qa-course" name="courseId" defaultValue="">
              <option value="">Not sure yet</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
          </Field>
        )}
      </div>
      {type === "PARLOUR" && (
        <Field label="Event date" htmlFor="qa-event-date">
          <Input id="qa-event-date" name="eventDate" type="date" />
        </Field>
      )}
      {canAssign && (
        <Field label="Give to" htmlFor="qa-owner">
          <Select id="qa-owner" name="ownerId" defaultValue="">
            <option value="">By the assignment rule</option>
            <option value="me">Me</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </Select>
        </Field>
      )}
      <Field label="Note" htmlFor="qa-note">
        <Textarea id="qa-note" name="note" rows={2} className="min-h-0" placeholder="What did they ask?" />
      </Field>
    </ActionModal>
  );
}

// ───────────── Note, tasks ─────────────

export function NoteForm({ leadId }: { leadId: number }) {
  const [state, action, pending] = useActionState(addNote.bind(null, leadId), undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={action} className="space-y-2">
      <Textarea name="body" rows={2} className="min-h-0" placeholder="Add a note…" aria-label="Note" required />
      {state?.errors?.body && <p className="text-xs text-red-600">{state.errors.body[0]}</p>}
      <div className="flex justify-end">
        <Button type="submit" variant="secondary" icon={ChatBubbleLeftEllipsisIcon} disabled={pending}>{pending ? "Saving…" : "Add note"}</Button>
      </div>
    </form>
  );
}

export function AddTaskButton({ leadId, staff, canAssign, ownerId }: { leadId: number; staff: Option[]; canAssign: boolean; ownerId: number | null }) {
  return (
    <ActionModal label="Add task" icon={<ClipboardDocumentListIcon />} variant="ghost" title="Add a task" submitLabel="Add task" action={addTask.bind(null, leadId)}>
      <Field label="What needs doing" htmlFor="task-title" required>
        <Input id="task-title" name="title" required placeholder="e.g. Send fee details, call back guardian" />
      </Field>
      <Field label="When" htmlFor="task-due" required>
        <Input id="task-due" name="dueAt" type="datetime-local" required />
      </Field>
      {canAssign && (
        <Field label="For" htmlFor="task-for">
          <Select id="task-for" name="assignedToId" defaultValue={ownerId ?? ""}>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </Select>
        </Field>
      )}
    </ActionModal>
  );
}

export function TaskCheck({ taskId, done, label }: { taskId: number; done: boolean; label: string }) {
  const [pending, setPending] = useState(false);
  return (
    <button
      type="button"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        const r = await toggleTask(taskId);
        setPending(false);
        if (r?.ok) showToast(r.ok);
        else if (r?.error) showToast(r.error, "danger");
      }}
      className={cx("grid size-5 shrink-0 place-items-center rounded border", done ? "border-green-600 bg-green-600 text-white" : "border-gray-300 bg-white hover:border-primary-600")}
      aria-label={done ? `Reopen: ${label}` : `Done: ${label}`}
    >
      {done && <CheckIcon className="size-3.5" />}
    </button>
  );
}

// ───────────── Assign ─────────────

export function AssignButton({ leadIds, staff, currentOwnerId, bulkFrom, menuItem }: { leadIds?: number[]; staff: Option[]; currentOwnerId?: number | null; bulkFrom?: string; menuItem?: boolean }) {
  return (
    <ActionModal
      label={bulkFrom ? "Assign selected" : "Reassign"}
      icon={<UserIcon />}
      variant={bulkFrom ? "secondary" : "ghost"}
      title={bulkFrom ? "Assign the selected leads" : "Give this lead to"}
      submitLabel="Assign"
      action={assignLeads}
      selectionFrom={bulkFrom}
      menuItem={menuItem}
      disabledText={bulkFrom ? "Tick some leads in the list first." : undefined}
    >
      {leadIds?.map((id) => <input key={id} type="hidden" name="leadIds" value={id} />)}
      <Field label="Counsellor" htmlFor="assign-owner">
        <Select id="assign-owner" name="ownerId" defaultValue={currentOwnerId ?? ""}>
          <option value="">Nobody (unassigned)</option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </Select>
      </Field>
    </ActionModal>
  );
}

export function AwayForm({ staffId, until }: { staffId: number; until: string }) {
  const [state, action, pending] = useActionState(setCounsellorAway.bind(null, staffId), undefined);
  return (
    <form action={action} className="flex items-center gap-2">
      <Input type="date" name="until" defaultValue={until} aria-label="Away until" className="w-40" />
      <Button type="submit" variant="secondary" disabled={pending}>{pending ? "…" : "Save"}</Button>
      {state?.ok && <span className="text-xs text-green-700">Saved</span>}
      {state?.error && <span className="text-xs text-red-600">{state.error}</span>}
    </form>
  );
}

// ───────────── Merge and delete ─────────────

export function MergeButton({ keepId, drop }: { keepId: number; drop: { id: number; name: string } }) {
  return (
    <ActionModal
      label="Merge"
      variant="secondary"
      title={`Merge ${drop.name} into this lead?`}
      description="Its courses, timeline and tasks move to this lead, blank details are filled in, and the other lead is deleted. This can't be undone."
      submitLabel="Merge"
      action={async () => mergeLead(keepId, drop.id)}
    />
  );
}

export function DeleteLeadButton({ leadId }: { leadId: number }) {
  return (
    <ActionModal
      label="Delete lead"
      icon={<TrashIcon />}
      menuItem
      triggerClassName="text-red-600"
      title="Delete this lead?"
      description="The lead and its timeline are removed for good. Use Lost instead to keep it in the reports."
      submitLabel="Delete"
      submitVariant="danger"
      action={async () => deleteLead(leadId)}
    />
  );
}
