import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/modules/team/access";
import { batchFormOptions } from "@/modules/batches/options";
import { Alert, PageHeader } from "@/components/ui";
import { BatchForm } from "../batch-form";

export const metadata: Metadata = { title: "New batch" };

export default async function NewBatchPage({ searchParams }: PageProps<"/admin/batches/new">) {
  const me = await requireStaff("batches.edit");
  const sp = await searchParams;
  const options = await batchFormOptions(me);
  const courseId = typeof sp.course === "string" ? Number(sp.course) : undefined;

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Batches", href: "/admin/batches" }, { label: "New" }]} title="New batch" description="A group of students taking a course together, with its weekly class times." />
      {options.courses.length === 0 ? (
        <Alert tone="amber">
          Add a classroom or hybrid course first in <Link href="/admin/courses/new" className="font-semibold underline">Courses</Link>.
        </Alert>
      ) : (
        <BatchForm {...options} defaultCourseId={courseId && options.courses.some((c) => c.id === courseId) ? courseId : undefined} />
      )}
    </>
  );
}
