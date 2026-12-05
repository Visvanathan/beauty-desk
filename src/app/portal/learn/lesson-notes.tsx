"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { PencilSquareIcon, TrashIcon } from "@heroicons/react/24/outline";
import { deleteNote, saveNote } from "@/modules/learning/portal-actions";
import { timestamp } from "@/modules/learning/rules";
import type { FormState } from "@/modules/team/schemas";
import { VIDEO_SEEK, VIDEO_TIME } from "./video-player";

type Note = { id: number; atSec: number | null; body: string };

/**
 * My notes beside the lesson (docs/modules/02-online-learning.md § 4). On a video lesson a new note
 * is stamped with the moment the video is at, and tapping the time jumps back there.
 */
export function LessonNotes({ enrolmentId, lessonId, notes, video }: { enrolmentId: number; lessonId: number; notes: Note[]; video: boolean }) {
  const [time, setTime] = useState(0);
  const [editing, setEditing] = useState<number | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const [state, run, pending] = useActionState(async (prev: FormState, fd: FormData) => {
    const r = await saveNote(enrolmentId, lessonId, prev, fd);
    if (r?.ok) {
      form.current?.reset();
      setEditing(null);
    }
    return r;
  }, undefined);

  useEffect(() => {
    if (!video) return;
    const on = (e: Event) => setTime(Math.floor((e as CustomEvent<number>).detail || 0));
    window.addEventListener(VIDEO_TIME, on);
    return () => window.removeEventListener(VIDEO_TIME, on);
  }, [video]);

  const seek = (sec: number) => window.dispatchEvent(new CustomEvent(VIDEO_SEEK, { detail: sec }));

  return (
    <section className="rounded-3xl border border-line bg-card p-6">
      <h3 className="inline-flex items-center gap-2 font-semibold text-secondary"><PencilSquareIcon className="size-5 text-primary" /> My notes</h3>
      <p className="mt-1 text-sm text-muted">Only you can see these.{video ? " Each note keeps the moment of the video." : ""}</p>

      <form ref={form} action={run} className="mt-4 space-y-2">
        <input type="hidden" name="atSec" value={time} />
        <textarea name="body" rows={2} maxLength={2000} required placeholder="Write a note…" className="w-full rounded-xl border border-line-strong/60 bg-white px-4 py-3 text-[15px] outline-none focus:border-primary focus:ring-4 focus:ring-primary/10" />
        <div className="flex flex-wrap items-center gap-3">
          <button disabled={pending} className="rounded-full bg-secondary px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
            {pending ? "Saving…" : video ? `Add note at ${timestamp(time)}` : "Add note"}
          </button>
          {state?.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
          {state?.errors?.body && <p role="alert" className="text-sm text-red-700">{state.errors.body[0]}</p>}
        </div>
      </form>

      {notes.length > 0 && (
        <ul className="mt-5 divide-y divide-line">
          {notes.map((n) => (
            <li key={n.id} className="flex gap-3 py-3 text-sm">
              {n.atSec !== null ? (
                <button type="button" onClick={() => seek(n.atSec!)} className="h-fit shrink-0 rounded-full bg-accent px-2.5 py-0.5 font-mono text-xs font-semibold text-primary hover:bg-primary hover:text-white" title="Jump to this moment">
                  {timestamp(n.atSec)}
                </button>
              ) : null}
              {editing === n.id ? (
                <form action={run} className="flex-1 space-y-2">
                  <input type="hidden" name="noteId" value={n.id} />
                  <textarea name="body" rows={2} maxLength={2000} defaultValue={n.body} required className="w-full rounded-xl border border-line-strong/60 bg-white px-3 py-2 outline-none focus:border-primary" />
                  <div className="flex gap-3 text-xs font-semibold">
                    <button disabled={pending} className="text-primary">Save</button>
                    <button type="button" onClick={() => setEditing(null)} className="text-muted">Cancel</button>
                  </div>
                </form>
              ) : (
                <p className="flex-1 whitespace-pre-line text-ink">{n.body}</p>
              )}
              {editing !== n.id && (
                <div className="flex shrink-0 gap-1">
                  <button type="button" onClick={() => setEditing(n.id)} className="rounded p-1 text-muted hover:text-primary" aria-label="Edit note"><PencilSquareIcon className="size-4" /></button>
                  <button type="button" onClick={() => deleteNote(enrolmentId, lessonId, n.id)} className="rounded p-1 text-muted hover:text-red-700" aria-label="Delete note"><TrashIcon className="size-4" /></button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
