"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { CheckCircleIcon, StarIcon } from "@heroicons/react/24/solid";
import { markComplete, saveReview, startQuiz, submitAssignment, submitQuiz } from "@/modules/learning/portal-actions";
import type { FormState } from "@/modules/team/schemas";

const primary = "inline-flex items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-primary-700 disabled:opacity-60";
const box = "w-full rounded-xl border border-line-strong/60 bg-white px-4 py-3 text-[15px] outline-none focus:border-primary focus:ring-4 focus:ring-primary/10";

function Message({ state }: { state: FormState }) {
  if (state?.ok) return <p role="status" className="text-sm text-green-700">{state.ok}</p>;
  if (state?.error) return <p role="alert" className="text-sm text-red-700">{state.error}</p>;
  return null;
}

export function CompleteButton({ enrolmentId, lessonId, done }: { enrolmentId: number; lessonId: number; done: boolean }) {
  const [state, run, pending] = useActionState(markComplete.bind(null, enrolmentId, lessonId), undefined);
  if (done || state?.ok) return <p className="inline-flex items-center gap-2 text-sm font-semibold text-green-700"><CheckCircleIcon className="size-5" /> Completed</p>;
  return (
    <form action={run} className="flex flex-wrap items-center gap-3">
      <button disabled={pending} className={primary}>{pending ? "Saving…" : "Mark complete"}</button>
      <Message state={state} />
    </form>
  );
}

export function StartQuizButton({ enrolmentId, lessonId, label }: { enrolmentId: number; lessonId: number; label: string }) {
  const [state, run, pending] = useActionState(startQuiz.bind(null, enrolmentId, lessonId), undefined);
  return (
    <form action={run} className="flex flex-wrap items-center gap-3">
      <button disabled={pending} className={primary}>{pending ? "Starting…" : label}</button>
      <Message state={state} />
    </form>
  );
}

type Question = { id: number; kind: string; text: string; image: string | null; options: { text: string; image: string | null }[] };

/** The quiz with an optional countdown; submits by itself when time runs out. */
export function QuizForm({ enrolmentId, lessonId, attemptId, questions, secondsLeft }: { enrolmentId: number; lessonId: number; attemptId: number; questions: Question[]; secondsLeft: number | null }) {
  const [state, run, pending] = useActionState(submitQuiz.bind(null, enrolmentId, lessonId, attemptId), undefined);
  const [left, setLeft] = useState(secondsLeft);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (secondsLeft === null) return;
    const started = Date.now();
    const t = setInterval(() => {
      const l = Math.max(0, secondsLeft - Math.floor((Date.now() - started) / 1000));
      setLeft(l);
      if (l === 0) {
        clearInterval(t);
        formRef.current?.requestSubmit();
      }
    }, 1000);
    return () => clearInterval(t);
  }, [secondsLeft]);
  return (
    <form ref={formRef} action={run} className="space-y-6">
      {left !== null && (
        <p className={`sticky top-20 z-10 ml-auto w-fit rounded-full px-4 py-1.5 font-mono text-sm font-semibold ${left < 60 ? "bg-red-50 text-red-700" : "bg-accent text-primary"}`}>
          {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} left
        </p>
      )}
      {questions.map((q, i) => (
        <fieldset key={q.id} className="rounded-2xl border border-line bg-card p-5">
          <legend className="sr-only">Question {i + 1}</legend>
          <p className="font-semibold text-secondary">{i + 1}. {q.text}</p>
          {q.kind === "MULTIPLE" && <p className="mt-1 text-xs text-muted">Choose all that apply.</p>}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {q.image && <img src={q.image} alt="" className="mt-3 max-h-64 rounded-xl" />}
          <div className={q.kind === "IMAGE" ? "mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4" : "mt-4 space-y-2"}>
            {q.options.map((o, j) => (
              <label key={j} className="flex cursor-pointer items-start gap-3 rounded-xl border border-line px-4 py-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-accent/50">
                <input type={q.kind === "MULTIPLE" ? "checkbox" : "radio"} name={`q${q.id}`} value={j} className="mt-0.5 accent-[var(--color-primary)]" />
                <span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {o.image && <img src={o.image} alt="" className="mb-2 aspect-square w-full rounded-lg object-cover" />}
                  {o.text}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={pending} className={primary}>{pending ? "Submitting…" : "Submit answers"}</button>
        <Message state={state} />
      </div>
    </form>
  );
}

export function AssignmentForm({ enrolmentId, lessonId, maxMb, photoConsent }: { enrolmentId: number; lessonId: number; maxMb: number; photoConsent: boolean }) {
  const [state, run, pending] = useActionState(submitAssignment.bind(null, enrolmentId, lessonId), undefined);
  if (state?.ok) return <p role="status" className="rounded-2xl bg-green-50 p-4 text-sm text-green-800">{state.ok}</p>;
  return (
    <form action={run} className="space-y-4 rounded-2xl border border-line bg-card p-5">
      <label className="block">
        <span className="text-sm font-semibold text-secondary">Photos or a short video</span>
        <input name="files" type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" capture="environment" className="mt-2 block w-full text-sm file:mr-4 file:rounded-full file:border-0 file:bg-accent file:px-4 file:py-2 file:font-semibold file:text-primary" />
        <span className="mt-1 block text-xs text-muted">Before / after and close-ups. Up to 8 files, {maxMb} MB each.</span>
        {state?.errors?.files?.[0] && <span className="mt-1 block text-sm text-red-700">{state.errors.files[0]}</span>}
      </label>
      <label className="block">
        <span className="text-sm font-semibold text-secondary">Note for your trainer <span className="font-normal text-muted">(optional)</span></span>
        <textarea name="note" rows={3} maxLength={1000} className={`${box} mt-2`} />
      </label>
      {photoConsent && (
        <label className="flex items-start gap-3 text-sm text-muted">
          <input type="checkbox" name="galleryOk" className="mt-1" /> The academy may show this work in its public gallery.
        </label>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={pending} className={primary}>{pending ? "Uploading…" : "Submit my work"}</button>
        <Message state={state} />
      </div>
    </form>
  );
}

export function ReviewForm({ enrolmentId, initial }: { enrolmentId: number; initial: { rating: number; body: string } | null }) {
  const [state, run, pending] = useActionState(saveReview.bind(null, enrolmentId), undefined);
  const [rating, setRating] = useState(initial?.rating ?? 0);
  if (state?.ok) return <p role="status" className="text-sm text-green-700">{state.ok}</p>;
  return (
    <form action={run} className="space-y-3">
      <input type="hidden" name="rating" value={rating} />
      <div className="flex gap-1" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} onClick={() => setRating(n)}>
            <StarIcon className={`size-7 ${n <= rating ? "text-amber-400" : "text-line-strong"}`} />
          </button>
        ))}
      </div>
      {state?.errors?.rating?.[0] && <p className="text-sm text-red-700">{state.errors.rating[0]}</p>}
      <textarea name="body" rows={3} maxLength={2000} defaultValue={initial?.body ?? ""} placeholder="What did you like? What could be better?" className={box} />
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={pending} className={primary}>{pending ? "Saving…" : initial ? "Update review" : "Post review"}</button>
        <Message state={state} />
      </div>
    </form>
  );
}
