"use client";

import { ArrowPathIcon, CalendarIcon, PlusIcon, XCircleIcon } from "@heroicons/react/24/outline";
import { addExtraSession, cancelSession, rescheduleSession, restoreSession } from "@/modules/batches/actions";
import { ActionModal } from "@/components/admin/action-modal";
import { Field, Input, Select, Textarea } from "@/components/ui";

type Option = { id: number; name: string };
type Session = { id: number; date: string; startTime: string; endTime: string; trainerId: number | null; classroomId: number | null; status: string };

function ClassFields({ s, trainers, classrooms, reasonLabel }: { s?: Session; trainers: Option[]; classrooms: Option[]; reasonLabel: string }) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Field label="Date" htmlFor="date" className="sm:col-span-3">
        <Input id="date" name="date" type="date" defaultValue={s?.date} required />
      </Field>
      <Field label="Starts" htmlFor="startTime">
        <Input id="startTime" name="startTime" type="time" defaultValue={s?.startTime ?? "10:00"} required />
      </Field>
      <Field label="Ends" htmlFor="endTime" className="sm:col-span-2">
        <Input id="endTime" name="endTime" type="time" defaultValue={s?.endTime ?? "13:00"} required />
      </Field>
      <Field label="Trainer" htmlFor="trainerId" className="sm:col-span-3">
        <Select id="trainerId" name="trainerId" defaultValue={s?.trainerId ?? ""}>
          <option value="">{s ? "No trainer" : "Lead trainer"}</option>
          {trainers.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </Select>
      </Field>
      <Field label="Room" htmlFor="classroomId" className="sm:col-span-3">
        <Select id="classroomId" name="classroomId" defaultValue={s?.classroomId ?? ""}>
          <option value="">{s ? "No room" : "Batch's room"}</option>
          {classrooms.map((r) => (
            <option key={r.id} value={r.id}>{r.name}</option>
          ))}
        </Select>
      </Field>
      <Field label={reasonLabel} htmlFor="reason" className="sm:col-span-3">
        <Textarea id="reason" name="reason" rows={2} />
      </Field>
    </div>
  );
}

export function SessionActions({ session, trainers, classrooms }: { session: Session; trainers: Option[]; classrooms: Option[] }) {
  if (session.status === "CANCELLED") {
    return (
      <ActionModal label="Restore" icon={<ArrowPathIcon />} iconOnly title="Put this class back on?" submitLabel="Restore" action={restoreSession.bind(null, session.id)} />
    );
  }
  if (session.status !== "SCHEDULED") return null;
  return (
    <div className="flex justify-end gap-1">
      <ActionModal
        label="Move"
        icon={<CalendarIcon />}
        iconOnly
        title="Move this class"
        description="Change the date, time, trainer or room of this one class. The weekly timetable stays the same."
        submitLabel="Move class"
        action={rescheduleSession.bind(null, session.id)}
      >
        <ClassFields s={session} trainers={trainers} classrooms={classrooms} reasonLabel="Reason (optional)" />
      </ActionModal>
      <ActionModal
        label="Cancel class"
        icon={<XCircleIcon />}
        iconOnly
        title="Cancel this class?"
        description="It stays in the list as cancelled, and can be restored. Add a make-up class with “Add extra class” if needed."
        submitLabel="Cancel class"
        submitVariant="danger"
        action={cancelSession.bind(null, session.id)}
      >
        <Field label="Reason" htmlFor="reason" required>
          <Textarea id="reason" name="reason" rows={2} required placeholder="e.g. Trainer unwell" />
        </Field>
      </ActionModal>
    </div>
  );
}

export function AddExtraClass({ batchId, trainers, classrooms }: { batchId: number; trainers: Option[]; classrooms: Option[] }) {
  return (
    <ActionModal
      label="Add extra class"
      icon={<PlusIcon />}
      title="Add an extra class"
      description="A make-up or revision class outside the weekly timetable."
      submitLabel="Add class"
      action={addExtraSession.bind(null, batchId)}
    >
      <ClassFields trainers={trainers} classrooms={classrooms} reasonLabel="What it's for (optional)" />
    </ActionModal>
  );
}
