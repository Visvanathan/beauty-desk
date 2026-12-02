import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftEndOnRectangleIcon } from "@heroicons/react/24/outline";
import { currentKiosk } from "@/modules/attendance/service";
import { kioskScanCard, leaveKioskMode } from "@/modules/attendance/actions";
import { CardScanner } from "@/components/attendance/card-scanner";
import { StaffCodeScreen } from "@/components/attendance/staff-code-screen";

export const metadata: Metadata = { title: "Kiosk", robots: { index: false, follow: false } };

/**
 * The shared screen at reception or the lab (docs/QR-LOGIN.md § 7.3, § 9). This browser holds a
 * bd_kiosk cookie; without one it shows how to make a kiosk. Students scan their ID card, and in
 * Staff mode the rotating check-in QR is shown.
 */
export default async function KioskPage() {
  const kiosk = await currentKiosk();

  if (!kiosk) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gray-50 p-6">
        <section className="max-w-md rounded-3xl bg-white p-8 text-center shadow-sm ring-1 ring-gray-950/5">
          <h1 className="text-2xl font-bold text-gray-950">This browser isn&apos;t a kiosk</h1>
          <p className="mt-3 text-gray-600">Sign in to the admin panel, open Settings → Kiosks and choose “Make this browser a kiosk”.</p>
          <Link href="/admin/settings/kiosks" className="mt-6 inline-block font-semibold text-primary-600 hover:underline">Open kiosk settings</Link>
        </section>
      </main>
    );
  }

  const attendance = kiosk.modes.includes("ATTENDANCE");
  const staff = kiosk.modes.includes("STAFF");

  return (
    <main className="min-h-screen bg-gray-50 p-5 sm:p-8">
      <header className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-primary-600">{kiosk.branch.name}</p>
          <h1 className="text-2xl font-bold text-gray-950">{kiosk.name}</h1>
        </div>
        <form action={leaveKioskMode}>
          <button className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold text-gray-600 ring-1 ring-gray-950/10 hover:bg-white">
            <ArrowLeftEndOnRectangleIcon className="size-5" aria-hidden /> Stop kiosk mode
          </button>
        </form>
      </header>

      <div className="mx-auto mt-6 max-w-3xl space-y-6">
        {attendance && (
          <section className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-gray-950/5 sm:p-8">
            <h2 className="text-lg font-semibold text-gray-950">Student attendance</h2>
            <p className="mb-5 mt-1 text-sm text-gray-500">Hold the ID card in front of the scanner, or use the camera.</p>
            <CardScanner action={kioskScanCard} big />
          </section>
        )}
        {staff && <StaffCodeScreen />}
        {!attendance && !staff && <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800 ring-1 ring-amber-600/20">This kiosk has no modes switched on. Change it in Settings → Kiosks.</p>}
      </div>
    </main>
  );
}
