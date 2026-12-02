"use client";

import { useActionState, useMemo, useState } from "react";
import { CalendarDaysIcon, ClockIcon, PlusIcon, TrashIcon, UserGroupIcon } from "@heroicons/react/24/outline";
import { saveBatch } from "@/modules/batches/actions";
import { planClasses, slotProblems, suggestBatchName } from "@/modules/batches/timetable";
import { WEEKDAYS, formatDay, formatTime } from "@/lib/dates";
import { Button, ButtonLink, Card, Checkbox, Field, Input, Select, Textarea } from "@/components/ui";
import { FormStatus } from "@/components/form-status";

export type BatchData = {
  id: number;
  courseId: number;
  branchId: number;
  classroomId: number | null;
  name: string;
  startDate: string;
  endDate: string | null;
  capacity: number;
  status: "PLANNED" | "OPEN" | "RUNNING" | "COMPLETED" | "CANCELLED";
  liveLink: string | null;
  notes: string | null;
  leadTrainerId: number | null;
  assistantIds: number[];
  slots: { weekday: number; startTime: string; endTime: string }[];
};

type Option = { id: number; name: string };

const STATUSES = { PLANNED: "Planned", OPEN: "Open for admission", RUNNING: "Running", COMPLETED: "Completed", CANCELLED: "Cancelled" } as const;

export function BatchForm({
  batch,
  courses,
  branches,
  classrooms,
  trainers,
  defaultCourseId,
  readOnly,
}: {
  batch?: BatchData;
  courses: (Option & { totalHours: number | null; mode: string })[];
  branches: Option[];
  classrooms: (Option & { branchId: number; seats: number })[];
  trainers: (Option & { courseIds: number[] })[];
  defaultCourseId?: number;
  readOnly?: boolean;
}) {
  const [state, action, pending] = useActionState(saveBatch.bind(null, batch?.id ?? null), undefined);
  const e = state?.errors;
  const [courseId, setCourseId] = useState(batch?.courseId ?? defaultCourseId ?? courses[0]?.id ?? 0);
  const [branchId, setBranchId] = useState(batch?.branchId ?? branches[0]?.id ?? 0);
  const [startDate, setStartDate] = useState(batch?.startDate ?? "");
  const [endDate, setEndDate] = useState(batch?.endDate ?? "");
  const [leadId, setLeadId] = useState<number | "">(batch?.leadTrainerId ?? "");
  const [slots, setSlots] = useState(batch?.slots.length ? batch.slots : [{ weekday: 6, startTime: "10:00", endTime: "13:00" }]);

  const course = courses.find((c) => c.id === courseId);
  const rooms = classrooms.filter((r) => r.branchId === branchId);
  // trainers who can teach this course first
  const sortedTrainers = [...trainers].sort((a, b) => Number(b.courseIds.includes(courseId)) - Number(a.courseIds.includes(courseId)) || a.name.localeCompare(b.name));
  const problems = slotProblems(slots);

  const preview = useMemo(() => {
    if (!startDate || problems.length) return null;
    return planClasses({ startDate, endDate: endDate || null, slots: slots.map((s, i) => ({ ...s, id: i + 1 })), totalHours: course?.totalHours });
  }, [startDate, endDate, slots, course?.totalHours, problems.length]);

  const suggested = course && startDate ? suggestBatchName(course.name, startDate, slots.map((s) => s.weekday)) : "";

  return (
    <form action={action} className="space-y-6">
      <FormStatus state={state} />
      <input type="hidden" name="slots" value={JSON.stringify(slots)} />
      <fieldset disabled={readOnly} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="min-w-0 space-y-6">
          <Card icon={CalendarDaysIcon} title="Batch">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Course" htmlFor="courseId" error={e?.courseId} required className="sm:col-span-2">
                <Select id="courseId" name="courseId" value={courseId} onChange={(ev) => setCourseId(Number(ev.target.value))} required>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Branch" htmlFor="branchId" error={e?.branchId} required>
                <Select id="branchId" name="branchId" value={branchId} onChange={(ev) => setBranchId(Number(ev.target.value))}>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Classroom" htmlFor="classroomId" error={e?.classroomId} help={rooms.length ? undefined : "No rooms at this branch yet: add them in Classrooms."}>
                <Select id="classroomId" name="classroomId" defaultValue={batch?.classroomId ?? ""} key={branchId}>
                  <option value="">Not set</option>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>{r.name} ({r.seats} seats)</option>
                  ))}
                </Select>
              </Field>
              <Field label="Start date" htmlFor="startDate" error={e?.startDate} required>
                <Input id="startDate" name="startDate" type="date" value={startDate} onChange={(ev) => setStartDate(ev.target.value)} required />
              </Field>
              <Field label="End date" htmlFor="endDate" error={e?.endDate} help={course?.totalHours ? `Blank = when the course's ${course.totalHours} hours are covered.` : "Blank = planned 90 days ahead."}>
                <Input id="endDate" name="endDate" type="date" value={endDate} min={startDate || undefined} onChange={(ev) => setEndDate(ev.target.value)} />
              </Field>
              <Field label="Batch name" htmlFor="name" error={e?.name} help="Blank = the suggested name." className="sm:col-span-2">
                <Input id="name" name="name" defaultValue={batch?.name} placeholder={suggested || "e.g. Bridal Makeup · Jan 2027 · Weekend"} />
              </Field>
            </div>
          </Card>

          <Card icon={ClockIcon} title="Weekly class times" description="Classes are made from these times automatically, skipping holidays. Changing them redoes upcoming classes; past, moved and cancelled classes stay as they are.">
            <ul className="space-y-2">
              {slots.map((s, i) => (
                <li key={i} className="flex flex-wrap items-center gap-2">
                  <Select value={s.weekday} onChange={(ev) => setSlots((all) => all.map((x, j) => (j === i ? { ...x, weekday: Number(ev.target.value) } : x)))} aria-label="Day" className="w-40">
                    {WEEKDAYS.map((d, n) => (
                      <option key={d} value={n}>{d}</option>
                    ))}
                  </Select>
                  <Input type="time" value={s.startTime} onChange={(ev) => setSlots((all) => all.map((x, j) => (j === i ? { ...x, startTime: ev.target.value } : x)))} aria-label="Starts" className="w-32" />
                  <span className="text-sm text-gray-400">to</span>
                  <Input type="time" value={s.endTime} onChange={(ev) => setSlots((all) => all.map((x, j) => (j === i ? { ...x, endTime: ev.target.value } : x)))} aria-label="Ends" className="w-32" />
                  {slots.length > 1 && (
                    <button type="button" onClick={() => setSlots((all) => all.filter((_, j) => j !== i))} className="rounded-md p-2 text-gray-400 hover:bg-gray-100 hover:text-red-600" aria-label="Remove class time">
                      <TrashIcon className="size-5" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {!readOnly && (
              <button type="button" onClick={() => setSlots((all) => [...all, { ...all[all.length - 1], weekday: (all[all.length - 1].weekday + 1) % 7 }])} className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary-600 hover:underline">
                <PlusIcon className="size-4" /> Add a class time
              </button>
            )}
            {(problems.length > 0 || e?.slots) && <p className="mt-2 text-xs text-red-600">{(e?.slots ?? problems)[0]}</p>}
            {preview && preview.classes.length > 0 && (
              <p className="mt-4 rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-600">
                <b>{preview.classes.length} classes</b>, {formatDay(preview.classes[0].date)} {formatTime(preview.classes[0].startTime)} to {formatDay(preview.classes.at(-1)!.date)}
                {!endDate && preview.endDate ? " (end worked out)" : ""}. Holidays are skipped when saved.
              </p>
            )}
          </Card>

          <Card title="Notes">
            <div className="grid gap-4">
              {course?.mode !== "OFFLINE" && (
                <Field label="Live class link" htmlFor="liveLink" error={e?.liveLink} help="Zoom or Google Meet, for online and hybrid batches.">
                  <Input id="liveLink" name="liveLink" defaultValue={batch?.liveLink ?? ""} placeholder="https://meet.google.com/…" />
                </Field>
              )}
              <Field label="Internal notes" htmlFor="notes" error={e?.notes}>
                <Textarea id="notes" name="notes" rows={3} defaultValue={batch?.notes ?? ""} />
              </Field>
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Seats and status">
            <div className="grid gap-4">
              <Field label="Seats" htmlFor="capacity" error={e?.capacity} help="Admissions above this need a manager.">
                <Input id="capacity" name="capacity" type="number" min={1} defaultValue={batch?.capacity ?? 12} />
              </Field>
              <Field label="Status" htmlFor="status" error={e?.status}>
                <Select id="status" name="status" defaultValue={batch?.status ?? "OPEN"}>
                  {Object.entries(STATUSES).map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </Select>
              </Field>
            </div>
          </Card>

          <Card icon={UserGroupIcon} title="Trainers" description="The lead trainer takes every class unless a class is given to someone else.">
            {trainers.length === 0 ? (
              <p className="text-sm text-gray-500">No trainer profiles yet. Add them in Trainers.</p>
            ) : (
              <div className="grid gap-4">
                <Field label="Lead trainer" htmlFor="leadTrainerId" error={e?.leadTrainerId}>
                  <Select id="leadTrainerId" name="leadTrainerId" value={leadId} onChange={(ev) => setLeadId(ev.target.value ? Number(ev.target.value) : "")}>
                    <option value="">Not set</option>
                    {sortedTrainers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                        {t.courseIds.includes(courseId) ? "" : " (not listed for this course)"}
                      </option>
                    ))}
                  </Select>
                </Field>
                <fieldset>
                  <legend className="text-sm font-medium text-gray-950">Assistants</legend>
                  <div className="mt-2 space-y-2">
                    {sortedTrainers
                      .filter((t) => t.id !== leadId)
                      .map((t) => (
                        <Checkbox key={t.id} name="assistantIds" value={String(t.id)} label={t.name} defaultChecked={batch?.assistantIds.includes(t.id)} />
                      ))}
                  </div>
                </fieldset>
              </div>
            )}
          </Card>
        </div>
      </fieldset>

      {!readOnly && (
        <div className="flex gap-3">
          <Button type="submit" disabled={pending || problems.length > 0}>{pending ? "Saving…" : batch ? "Save batch" : "Create batch"}</Button>
          <ButtonLink href={batch ? `/admin/batches/${batch.id}` : "/admin/batches"} variant="secondary">Cancel</ButtonLink>
        </div>
      )}
    </form>
  );
}
