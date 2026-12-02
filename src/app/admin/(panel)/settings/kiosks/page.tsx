import type { Metadata } from "next";
import Link from "next/link";
import { ComputerDesktopIcon, QrCodeIcon } from "@heroicons/react/24/outline";
import { db } from "@/lib/db";
import { formatDay, formatTime, zonedIsoDate } from "@/lib/dates";
import { getSettings } from "@/modules/settings/service";
import { branchScope, can, requireStaff } from "@/modules/team/access";
import { currentKiosk } from "@/modules/attendance/service";
import { deleteKiosk } from "@/modules/attendance/actions";
import { Badge, Card, PageHeader, Table } from "@/components/ui";
import { ClusterLayout, SETTINGS_NAV } from "@/components/admin/cluster-nav";
import { DeleteButton } from "@/components/delete-button";
import { CreateKioskForm, KioskPowerButton } from "@/components/attendance/kiosk-actions";

export const metadata: Metadata = { title: "Kiosks" };

const MODE: Record<string, string> = { ATTENDANCE: "Student attendance", STAFF: "Staff check-in" };

/**
 * Settings → Kiosks (docs/QR-LOGIN.md § 7.3, § 9). A kiosk is a browser that stays signed in at a
 * branch: students scan their ID cards, and staff scan the rotating check-in QR. The cookie is what
 * makes it a kiosk, so the row can be switched off or removed from here at any time.
 */
export default async function KiosksPage() {
  const me = await requireStaff("settings.view");
  const settings = await getSettings();
  const tz = settings.timezone;
  const scope = branchScope(me);
  const editable = can(me, "settings.edit");

  const [branches, kiosks, here] = await Promise.all([
    editable
      ? db.branch.findMany({ where: { isActive: true, ...(scope && { id: { in: scope } }) }, orderBy: { name: "asc" }, select: { id: true, name: true } })
      : Promise.resolve([]),
    db.kioskDevice.findMany({
      where: scope ? { branchId: { in: scope } } : {},
      include: { branch: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    }),
    currentKiosk(),
  ]);

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Settings", href: "/admin/settings/general" }, { label: "Kiosks" }]}
        title="Kiosks"
        description="Shared browsers at a branch: students scan their ID cards, staff scan the check-in QR."
      />
      <ClusterLayout items={SETTINGS_NAV}>
        {here && (
          <Card title="This browser is a kiosk" icon={QrCodeIcon} description={`${here.name} · ${here.branch.name}`}>
            <p className="text-sm text-gray-600">
              Open the kiosk screen, or stop kiosk mode on this browser. The kiosk stays in the list below until you remove it.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link href="/kiosk" className="rounded-lg bg-primary-600 px-3 py-2 text-sm font-semibold text-white hover:bg-primary-700">Open kiosk screen</Link>
            </div>
          </Card>
        )}

        {editable && (
          <Card title="Make this browser a kiosk" icon={ComputerDesktopIcon} description="Use a computer that stays at the desk. It stays signed in as this kiosk, not as you.">
            <CreateKioskForm branches={branches} />
          </Card>
        )}

        <Card title="All kiosks" description="Switching one off stops it at once; removing it also forgets its cookie.">
          <Table
            head={["Kiosk", "Branch", "Modes", "Status", "Last seen", ""]}
            empty={kiosks.length ? undefined : "No kiosks yet"}
            emptyText={kiosks.length ? undefined : editable ? "Make one above on the computer that will sit at the desk." : "Ask an Owner or Manager to set one up."}
            emptyIcon={ComputerDesktopIcon}
          >
            {kiosks.map((k) => (
              <tr key={k.id} className={k.isActive ? undefined : "text-gray-400"}>
                <td className="font-medium">{k.name}</td>
                <td className="text-gray-600">{k.branch.name}</td>
                <td className="text-gray-600">{k.modes.map((m) => MODE[m] ?? m).join(", ") || "—"}</td>
                <td>
                  <Badge tone={k.isActive ? "green" : "gray"}>{k.isActive ? "On" : "Off"}</Badge>
                </td>
                <td className="text-gray-600">
                  {k.lastSeenAt ? `${formatDay(zonedIsoDate(k.lastSeenAt, tz))}, ${formatTime(k.lastSeenAt, tz)}` : "Never"}
                </td>
                <td>
                  {editable && (
                    <div className="flex flex-wrap items-start justify-end gap-2">
                      <KioskPowerButton id={k.id} active={k.isActive} />
                      <DeleteButton
                        action={deleteKiosk.bind(null, k.id)}
                        label="Remove"
                        confirmText={`Remove the kiosk “${k.name}”? The browser stops working as a kiosk at once.`}
                      />
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        </Card>
      </ClusterLayout>
    </>
  );
}
