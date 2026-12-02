import type { Metadata } from "next";
import Link from "next/link";
import { BookOpenIcon, PlusIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatINR } from "@/lib/money";
import { like } from "@/lib/search";
import { can, requireStaff } from "@/modules/team/access";
import { COURSE_MODES, COURSE_STATUSES, durationText } from "@/modules/courses/slug";
import { Badge, ButtonLink, PageHeader, Table, type BadgeTone } from "@/components/ui";
import { ClusterLayout, COURSES_NAV } from "@/components/admin/cluster-nav";
import { TableSearch } from "@/components/admin/list-toolbar";
import type { Prisma } from "@/generated/prisma/client";

export const metadata: Metadata = { title: "Courses" };

const STATUS_TONE: Record<keyof typeof COURSE_STATUSES, BadgeTone> = { DRAFT: "amber", PUBLISHED: "green", HIDDEN: "gray", ARCHIVED: "red" };
const MODE_TONE: Record<keyof typeof COURSE_MODES, BadgeTone> = { OFFLINE: "brand", ONLINE: "blue", HYBRID: "violet" };

export default async function CoursesPage({ searchParams }: PageProps<"/admin/courses">) {
  const me = await requireStaff("courses.view");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const category = typeof sp.category === "string" ? Number(sp.category) : 0;
  const mode = typeof sp.mode === "string" && sp.mode in COURSE_MODES ? (sp.mode as keyof typeof COURSE_MODES) : undefined;
  const status = typeof sp.status === "string" && sp.status in COURSE_STATUSES ? (sp.status as keyof typeof COURSE_STATUSES) : undefined;

  const where: Prisma.CourseWhereInput = {
    ...(q && { OR: [{ name: like(q) }, { code: like(q) }] }),
    ...(category && { categoryId: category }),
    ...(mode && { mode }),
    ...(status ? { status } : { status: { not: "ARCHIVED" } }),
  };
  const [courses, categories] = await Promise.all([
    db.course.findMany({
      where,
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: { category: { select: { name: true } }, _count: { select: { batches: true, modules: true, feePlans: true } } },
    }),
    db.courseCategory.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
  ]);
  const canEdit = can(me, "courses.edit");
  const filterHref = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged = { q: q || undefined, category: category ? String(category) : undefined, mode, status, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    const s = p.toString();
    return `/admin/courses${s ? `?${s}` : ""}`;
  };
  const chip = (active: boolean) => `rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset ${active ? "bg-primary-50 text-primary-700 ring-primary-600/30" : "bg-white text-gray-600 ring-gray-950/10 hover:bg-gray-50"}`;

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Courses" }]}
        title="Courses"
        description="Everything the academy teaches: syllabus, fees, payment plans and certificate rules."
        actions={canEdit && <ButtonLink href="/admin/courses/new" icon={PlusIcon}>Add course</ButtonLink>}
      />
      <ClusterLayout items={COURSES_NAV}>
        <Table
          head={["Course", "Category", "Mode", "Duration", "Fee", "Syllabus", "Batches", "Status"]}
          empty={courses.length ? undefined : q || category || mode || status ? "No courses match" : "No courses yet"}
          emptyText={courses.length ? undefined : canEdit ? "Add your first course." : undefined}
          emptyIcon={BookOpenIcon}
          toolbar={
            <div className="flex w-full flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                <Link href={filterHref({ mode: undefined })} className={chip(!mode)}>All modes</Link>
                {(Object.keys(COURSE_MODES) as (keyof typeof COURSE_MODES)[]).map((m) => (
                  <Link key={m} href={filterHref({ mode: m })} className={chip(mode === m)}>{COURSE_MODES[m]}</Link>
                ))}
                <span className="mx-1 w-px bg-gray-200" />
                {categories.map((c) => (
                  <Link key={c.id} href={filterHref({ category: category === c.id ? undefined : String(c.id) })} className={chip(category === c.id)}>{c.name}</Link>
                ))}
                <span className="mx-1 w-px bg-gray-200" />
                <Link href={filterHref({ status: status === "ARCHIVED" ? undefined : "ARCHIVED" })} className={chip(status === "ARCHIVED")}>Archived</Link>
              </div>
              <TableSearch q={q} keep={{ category: category ? String(category) : undefined, mode, status }} placeholder="Search name or code" />
            </div>
          }
        >
          {courses.map((c) => (
            <tr key={c.id} className="transition hover:bg-gray-50">
              <td>
                <Link href={`/admin/courses/${c.id}`} className="font-medium hover:text-primary-600">{c.name}</Link>
                <p className="text-xs text-gray-500">
                  <code>{c.code}</code>
                  {c.featured && <span className="ml-2 text-amber-600">★ Featured</span>}
                </p>
              </td>
              <td className="text-gray-600">{c.category.name}</td>
              <td><Badge tone={MODE_TONE[c.mode]}>{COURSE_MODES[c.mode]}</Badge></td>
              <td className="text-gray-600">
                {durationText(c.durationValue, c.durationUnit)}
                {c.totalHours ? <span className="text-gray-400"> · {c.totalHours} h</span> : null}
              </td>
              <td className="font-medium">
                {formatINR(c.fee)}
                {Number(c.kitFee) > 0 && <p className="text-xs font-normal text-gray-500">+ kit {formatINR(c.kitFee)}</p>}
              </td>
              <td className="text-gray-600">{c._count.modules ? `${c._count.modules} modules` : <span className="text-amber-600">Not added</span>}</td>
              <td className="text-gray-600">{c._count.batches}</td>
              <td><Badge tone={STATUS_TONE[c.status]}>{COURSE_STATUSES[c.status]}</Badge></td>
            </tr>
          ))}
        </Table>
      </ClusterLayout>
    </>
  );
}
