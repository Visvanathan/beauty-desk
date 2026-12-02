import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireStaff } from "@/modules/team/access";
import { Alert, PageHeader } from "@/components/ui";
import { CourseForm } from "../course-form";

export const metadata: Metadata = { title: "Add course" };

export default async function NewCoursePage() {
  await requireStaff("courses.edit");
  const [categories, branches] = await Promise.all([
    db.courseCategory.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    db.branch.findMany({ where: { isActive: true, hasAcademy: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true, name: true } }),
  ]);

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Courses", href: "/admin/courses" }, { label: "Add" }]} title="Add course" description="Start with the basics. The syllabus and fee plans come next." />
      {categories.length === 0 ? (
        <Alert tone="amber">
          Add a course category first (for example Makeup or Hair) in <Link href="/admin/courses/categories" className="font-semibold underline">Categories</Link>.
        </Alert>
      ) : (
        <CourseForm categories={categories} branches={branches} />
      )}
    </>
  );
}
