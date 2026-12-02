import type { Metadata } from "next";
import Link from "next/link";
import { ChatBubbleLeftRightIcon, ClockIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { addDays, formatDay, isoDate, todayIso } from "@/lib/dates";
import { like } from "@/lib/search";
import { formatINR, toNumber } from "@/lib/money";
import { getSettings } from "@/modules/settings/service";
import { branchScope, requireStaff } from "@/modules/team/access";
import { formatPhone, phoneDigits } from "@/modules/crm/rules";
import { ageing, daysOverdue, instalmentBalance } from "@/modules/fees/rules";
import { Badge, cx, PageHeader, Table } from "@/components/ui";
import { ClusterLayout } from "@/components/admin/cluster-nav";
import { TableSearch } from "@/components/admin/list-toolbar";
import type { Prisma } from "@/generated/prisma/client";
import { feesNav } from "../nav";

export const metadata: Metadata = { title: "Fee dues" };

const TABS = [
  { id: "overdue", label: "Overdue" },
  { id: "today", label: "Due today" },
  { id: "week", label: "Next 7 days" },
  { id: "all", label: "All unpaid" },
] as const;
type TabId = (typeof TABS)[number]["id"];

/** Dues list (docs § 8 Fee screens): overdue, today and this week, with ageing and a WhatsApp reminder per row. */
export default async function DuesPage({ searchParams }: PageProps<"/admin/fees/dues">) {
  const me = await requireStaff("fees.view");
  const sp = await searchParams;
  const tab: TabId = TABS.find((t) => t.id === sp.tab)?.id ?? "overdue";
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const courseId = Number(sp.course) || null;
  const settings = await getSettings();
  const tz = settings.timezone;
  const today = todayIso(tz);
  const scope = branchScope(me);
  const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
  const range: Record<TabId, Prisma.DateTimeFilter> = {
    overdue: { lt: day(today) },
    today: { equals: day(today) },
    week: { gte: day(today), lte: day(addDays(today, 7)) },
    all: {},
  };
  const base: Prisma.FeeInstalmentWhereInput = {
    status: { in: ["DUE", "PART_PAID"] },
    feePlan: {
      status: "ACTIVE",
      enrolment: {
        ...(courseId && { courseId }),
        student: { archivedAt: null, ...(scope && { branchId: { in: scope } }), ...(q && { OR: [{ name: like(q) }, { admissionNo: like(q) }, { phone: { contains: q.replace(/\D/g, "") || q } }] }) },
      },
    },
  };
  const [rows, counts, courses] = await Promise.all([
    db.feeInstalment.findMany({
      where: { ...base, dueDate: range[tab] },
      orderBy: [{ dueDate: "asc" }, { id: "asc" }],
      take: 300,
      include: { feePlan: { select: { enrolment: { select: { course: { select: { name: true } }, batch: { select: { name: true } }, student: { select: { id: true, name: true, admissionNo: true, phone: true, status: true } } } } } } },
    }),
    Promise.all(TABS.map((t) => db.feeInstalment.count({ where: { ...base, dueDate: range[t.id] } }))),
    db.course.findMany({ where: { status: { not: "ARCHIVED" } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const list = rows.map((r) => ({ ...r, balance: instalmentBalance({ amount: toNumber(r.amount), paidAmount: toNumber(r.paidAmount), lateFee: toNumber(r.lateFee), lateFeeWaived: r.lateFeeWaived }), due: isoDate(r.dueDate) }));
  const total = list.reduce((a, r) => a + r.balance, 0);
  const href = (p: Record<string, string | undefined>) => {
    const params = new URLSearchParams(Object.entries({ tab, q: q || undefined, course: courseId ? String(courseId) : undefined, ...p }).filter((e): e is [string, string] => !!e[1]));
    return `/admin/fees/dues?${params}`;
  };

  return (
    <>
      <PageHeader breadcrumbs={[{ label: "Fees", href: "/admin/fees/collect" }, { label: "Dues" }]} title="Dues" description="Unpaid instalments. Students on hold are marked; fee reminders skip them." />
      <ClusterLayout items={await feesNav(me)}>
        <div className="flex flex-wrap gap-2">
          {TABS.map((t, i) => (
            <Link key={t.id} href={href({ tab: t.id })} className={cx("rounded-full px-3 py-1 text-sm font-medium ring-1", tab === t.id ? "bg-primary-600 text-white ring-primary-600" : "bg-white text-gray-700 ring-gray-950/10 hover:bg-gray-50")}>
              {t.label} <span className={tab === t.id ? "text-white/80" : "text-gray-400"}>{counts[i]}</span>
            </Link>
          ))}
        </div>
        <Table
          head={["Student", "Course", "Instalment", "Due", "Balance", "Ageing", ""]}
          empty={list.length ? undefined : "Nothing due here"}
          emptyIcon={ClockIcon}
          toolbar={
            <>
              <form className="flex items-center gap-2">
                <input type="hidden" name="tab" value={tab} />
                {q && <input type="hidden" name="q" value={q} />}
                <select name="course" defaultValue={courseId ?? ""} aria-label="Course" className="rounded-lg border-0 py-1.5 pr-8 text-sm shadow-sm ring-1 ring-gray-950/10">
                  <option value="">All courses</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <button className="rounded-lg px-3 py-1.5 text-sm font-semibold shadow-sm ring-1 ring-gray-950/10 hover:bg-gray-50">Filter</button>
              </form>
              <TableSearch q={q} keep={{ tab, course: courseId ? String(courseId) : undefined }} placeholder="Student, phone or admission no." />
            </>
          }
          footer={list.length ? <p className="text-sm text-gray-700">{list.length}{list.length === 300 ? "+" : ""} instalments · <span className="font-semibold">{formatINR(total)}</span> to collect</p> : undefined}
        >
          {list.map((r) => {
            const s = r.feePlan.enrolment.student;
            const late = daysOverdue(r.due, today);
            const msg = `Hi ${s.name.split(" ")[0]}, a gentle reminder from ${settings.academy_name}: your fee of ${formatINR(r.balance)} (${r.label}) ${late ? `was due on ${formatDay(r.due, { year: false })}` : `is due on ${formatDay(r.due, { year: false })}`}. Please pay at the desk or reply for a payment link. Thank you!`;
            return (
              <tr key={r.id} className="hover:bg-gray-50">
                <td>
                  <Link href={`/admin/fees/collect?student=${s.id}`} className="font-medium hover:text-primary-600">{s.name}</Link>
                  <p className="text-xs text-gray-500">{s.admissionNo} · {formatPhone(s.phone)}</p>
                </td>
                <td className="text-gray-600">
                  {r.feePlan.enrolment.course.name}
                  {r.feePlan.enrolment.batch && <p className="text-xs text-gray-400">{r.feePlan.enrolment.batch.name}</p>}
                </td>
                <td className="text-gray-600">{r.label}{toNumber(r.lateFee) > 0 && !r.lateFeeWaived && <p className="text-xs text-red-600">incl. late fee {formatINR(r.lateFee)}</p>}</td>
                <td className={late ? "font-medium text-red-600" : ""}>{formatDay(r.due, { year: true, weekday: false })}</td>
                <td className="font-semibold">{formatINR(r.balance)}</td>
                <td>
                  <span className="text-gray-600">{late ? `${late} day${late > 1 ? "s" : ""}` : "—"}</span>
                  {late > 0 && <p className="text-xs text-gray-400">{ageing(late)}</p>}
                  {s.status === "ON_HOLD" && <Badge tone="amber">On hold</Badge>}
                </td>
                <td>
                  <a href={`https://wa.me/${phoneDigits(s.phone)}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer" title="Remind on WhatsApp" aria-label={`Remind ${s.name} on WhatsApp`} className="inline-flex rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-green-600">
                    <ChatBubbleLeftRightIcon className="size-5" />
                  </a>
                </td>
              </tr>
            );
          })}
        </Table>
      </ClusterLayout>
    </>
  );
}
