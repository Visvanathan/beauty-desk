import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, ArrowRightIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { getSettings } from "@/modules/settings/service";
import { playbackFor } from "@/modules/learning/service";
import { btn, container, PublicShell } from "@/components/public-site";
import { VideoPlayer } from "@/app/portal/learn/video-player";

type Props = PageProps<"/courses/[slug]/preview/[lesson]">;

async function getLesson(slug: string, id: number) {
  return db.lesson.findFirst({
    where: { id, isPreview: true, section: { course: { slug, status: "PUBLISHED" } } },
    include: { video: true, section: { select: { course: { select: { name: true, slug: true, mode: true } } } } },
  });
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await params;
  const lesson = await getLesson(p.slug, Number(p.lesson) || 0);
  return { title: lesson ? `${lesson.title} · free preview` : "Preview" };
}

/** A free preview lesson, playable without buying (docs/modules/02-online-learning.md § 2). */
export default async function PreviewPage({ params }: Props) {
  const p = await params;
  const [lesson, settings] = await Promise.all([getLesson(p.slug, Number(p.lesson) || 0), getSettings()]);
  if (!lesson) notFound();
  const course = lesson.section.course;
  const playback = lesson.kind === "VIDEO" ? playbackFor(lesson.video, "p") : null;
  const buy = course.mode !== "OFFLINE";

  return (
    <PublicShell settings={settings} cta={false}>
      <section className={`${container} max-w-4xl py-12`}>
        <Link href={`/courses/${course.slug}`} className="inline-flex items-center gap-2 text-sm font-medium text-muted hover:text-primary"><ArrowLeftIcon className="size-4" /> {course.name}</Link>
        <p className="mt-6 text-xs font-bold uppercase tracking-[.2em] text-primary">Free preview</p>
        <h1 className="mt-2 font-serif text-4xl font-semibold text-secondary">{lesson.title}</h1>
        <div className="mt-8">
          {lesson.kind === "VIDEO" ? (
            playback ? <VideoPlayer enrolmentId={null} lessonId={lesson.id} playback={playback} startAt={0} watermark={settings.academy_name} track={false} /> : <p className="text-muted">This video is being prepared.</p>
          ) : lesson.kind === "PDF" && lesson.file ? (
            <iframe src={`/api/learning/lesson-file/${lesson.id}#toolbar=0`} title={lesson.title} className="h-[75vh] w-full rounded-2xl border border-line bg-white" />
          ) : (
            <div className="whitespace-pre-line rounded-2xl border border-line bg-card p-6 text-[15px] leading-8">{lesson.body || lesson.description}</div>
          )}
        </div>
        {lesson.description && lesson.kind !== "TEXT" && <p className="mt-6 whitespace-pre-line text-muted">{lesson.description}</p>}
        <div className="mt-10 rounded-3xl bg-accent/60 p-8 text-center">
          <p className="font-serif text-2xl font-semibold text-secondary">Liked it? Get the full course.</p>
          <Link href={buy ? `/checkout/${course.slug}` : `/courses/${course.slug}`} className={`${btn} mt-5`}>{buy ? "Buy now" : "See the course"} <ArrowRightIcon className="size-4" /></Link>
        </div>
      </section>
    </PublicShell>
  );
}
