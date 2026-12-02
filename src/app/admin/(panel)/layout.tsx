import type { Metadata } from "next";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { addDays, todayIso, zonedToUtc } from "@/lib/dates";
import { isDemoMode } from "@/lib/demo";
import { can, requireStaff } from "@/modules/team/access";
import { staffLogout } from "@/modules/team/auth-actions";
import { getSettings } from "@/modules/settings/service";
import { Wordmark } from "@/components/wordmark";
import { ADMIN_NAV } from "./nav";
import { AdminShell } from "./admin-shell";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · Admin" }, robots: { index: false } };

export default async function AdminPanelLayout({ children }: LayoutProps<"/admin">) {
  const [staff, settings] = await Promise.all([requireStaff(), getSettings()]);

  const items = ADMIN_NAV.flatMap((g) => g.items).filter(
    (i) => (!i.permission || can(staff, i.permission)) && (!i.feature || Boolean(settings[i.feature])),
  );
  const visible = items.map((i) => i.key);
  const soon = items.filter((i) => i.soon).map((i) => i.key);

  const tz = settings.timezone;
  const endOfToday = zonedToUtc(addDays(todayIso(tz), 1), "00:00", tz);
  const [unreadNotifications, dueFollowUps] = await Promise.all([
    db.staffNotification.count({ where: { staffId: staff.id, readAt: null } }),
    // the Enquiries badge: my follow-ups due by the end of today
    visible.includes("enquiries") ? db.lead.count({ where: { ownerId: staff.id, stage: { isWon: false }, nextFollowUpAt: { lt: endOfToday } } }) : 0,
  ]);

  return (
    <>
      {isDemoMode() && (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-amber-100 px-4 py-1.5 text-center text-xs text-amber-900">
          <span className="font-bold uppercase tracking-wider">Demo version</span>
          <span>
            Sample data. You are signed in as <b>{staff.role.name}</b>, so you see only what that job needs.
          </span>
          <form action={staffLogout}>
            <button type="submit" className="rounded-md bg-white/70 px-2 py-0.5 font-semibold text-amber-900 ring-1 ring-amber-900/20 hover:bg-white">
              Switch role
            </button>
          </form>
        </div>
      )}
      <AdminShell
        initialCollapsed={(await cookies()).get("admin_sidebar")?.value === "collapsed"}
        visible={visible}
        soon={soon}
        badges={dueFollowUps ? { enquiries: dueFollowUps } : {}}
        unreadNotifications={unreadNotifications}
        admin={{ name: staff.name, email: staff.email, role: staff.role.name }}
        wordmark={<Wordmark name={settings.academy_name} logo={settings.logo} />}
        logout={staffLogout}
      >
        {children}
      </AdminShell>
    </>
  );
}
