import type { Metadata } from "next";
import { TagIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { can, requireStaff } from "@/modules/team/access";
import { Card, PageHeader } from "@/components/ui";
import { ClusterLayout, COURSES_NAV } from "@/components/admin/cluster-nav";
import { AddCategory, CategoryRow } from "./category-forms";

export const metadata: Metadata = { title: "Course categories" };

export default async function CategoriesPage() {
  const me = await requireStaff("courses.view");
  const categories = await db.courseCategory.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { _count: { select: { courses: true } } },
  });
  const canEdit = can(me, "courses.edit");
  const canDelete = can(me, "courses.delete");

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Courses", href: "/admin/courses" }, { label: "Categories" }]} title="Course categories" description="Groups for the course list and the website, for example Makeup, Hair, Nails, Skin." />
      <ClusterLayout items={COURSES_NAV}>
        <div className="space-y-6">
          {canEdit && (
            <Card icon={TagIcon} title="Add a category">
              <AddCategory />
            </Card>
          )}
          <Card title={`${categories.length} categor${categories.length === 1 ? "y" : "ies"}`} bodyClassName="p-0">
            {categories.length === 0 ? (
              <p className="px-6 py-8 text-center text-sm text-gray-500">No categories yet.</p>
            ) : (
              <ul className="divide-y divide-gray-950/5">
                {categories.map((c) => (
                  <CategoryRow
                    key={c.id}
                    readOnly={!canEdit}
                    canDelete={canDelete}
                    category={{ id: c.id, name: c.name, sortOrder: c.sortOrder, isActive: c.isActive, courses: c._count.courses }}
                  />
                ))}
              </ul>
            )}
          </Card>
        </div>
      </ClusterLayout>
    </>
  );
}
