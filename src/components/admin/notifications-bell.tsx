"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { AcademicCapIcon, BanknotesIcon, BellIcon, BellSlashIcon, CalendarDaysIcon, CubeIcon, ExclamationTriangleIcon, FunnelIcon, ChatBubbleLeftRightIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { bellClear, bellDelete, bellList, bellMarkAllRead, bellMarkRead, bellUnread, type BellItem } from "@/modules/notifications/admin-actions";
import { cx } from "@/components/ui";
import { ago } from "./time";

const ICONS = { enquiry: FunnelIcon, admission: AcademicCapIcon, fee: BanknotesIcon, class: CalendarDaysIcon, stock: CubeIcon, warning: ExclamationTriangleIcon, message: ChatBubbleLeftRightIcon } as const;
const TONES: Record<string, string> = { enquiry: "text-sky-600", admission: "text-primary-600", fee: "text-emerald-600", class: "text-violet-600", stock: "text-amber-600", warning: "text-amber-500", message: "text-emerald-600" };

const noop = () => () => {};
const POLL_MS = 30_000;

/**
 * The bell in the admin top bar, like the original panel's database notifications:
 * a badge with the unread count (checked every 30 seconds) and a slide-over list.
 */
export function NotificationsBell({ initialUnread }: { initialUnread: number }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [unread, setUnread] = useState(initialUnread);
  const [items, setItems] = useState<BellItem[] | null>(null);
  const [, start] = useTransition();
  const mounted = useSyncExternalStore(noop, () => true, () => false);

  const load = useCallback(async () => {
    const res = await bellList();
    setItems(res.items);
    setUnread(res.unread);
  }, []);

  // Poll while the tab is visible; refresh the list too when the panel is open.
  useEffect(() => {
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        if (ref.current?.open) await load();
        else setUnread(await bellUnread());
      } catch {
        // signed out or offline: try again next time
      }
    };
    const id = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [load]);

  const open = () => {
    ref.current?.showModal();
    start(load);
  };

  const openItem = (n: BellItem) => {
    start(async () => {
      if (!n.read) await bellMarkRead(n.id);
      ref.current?.close();
      if (n.url) router.push(n.url);
      await load();
    });
  };

  const act = (fn: () => Promise<void>) => start(async () => { await fn(); await load(); });

  return (
    <>
      <button type="button" onClick={open} className="relative rounded-lg p-1.5 text-gray-400 hover:text-gray-500" aria-label={unread ? `Notifications (${unread} unread)` : "Notifications"}>
        <BellIcon className="size-6" />
        {unread > 0 && (
          <span className="absolute -end-0.5 -top-0.5 grid min-w-5 place-items-center rounded-md bg-primary-600 px-1 text-[11px] font-semibold leading-5 text-white">{unread > 99 ? "99+" : unread}</span>
        )}
      </button>

      {mounted &&
        createPortal(
          <dialog
            ref={ref}
            onClick={(e) => e.target === ref.current && ref.current?.close()}
            className="m-0 ms-auto h-dvh max-h-none w-full max-w-md bg-transparent p-0 backdrop:bg-gray-950/50 open:flex"
            aria-label="Notifications"
          >
            <div className="flex h-full w-full flex-col bg-white shadow-xl ring-1 ring-gray-950/5">
              <header className="border-b border-gray-200 px-6 pb-5 pt-6">
                <div className="flex items-start gap-3">
                  <h2 className="flex flex-1 items-center gap-2 text-base font-semibold text-gray-950">
                    Notifications
                    {unread > 0 && <span className="rounded-md bg-primary-50 px-1.5 py-0.5 text-xs font-medium text-primary-700 ring-1 ring-primary-600/10">{unread}</span>}
                  </h2>
                  <button type="button" onClick={() => ref.current?.close()} className="-m-1.5 rounded-lg p-1.5 text-gray-400 hover:text-gray-500" aria-label="Close">
                    <XMarkIcon className="size-5" />
                  </button>
                </div>
                {items && items.length > 0 && (
                  <div className="mt-2 flex gap-4 text-sm font-semibold">
                    {unread > 0 && (
                      <button type="button" onClick={() => act(bellMarkAllRead)} className="text-primary-600 hover:underline">Mark all as read</button>
                    )}
                    <button type="button" onClick={() => act(bellClear)} className="text-rose-600 hover:underline">Clear</button>
                  </div>
                )}
              </header>

              <div className="flex-1 overflow-y-auto">
                {items === null ? (
                  <p className="px-6 py-10 text-center text-sm text-gray-500">Loading…</p>
                ) : items.length === 0 ? (
                  <div className="flex flex-col items-center px-6 py-16 text-center">
                    <span className="grid size-12 place-items-center rounded-full bg-gray-100 text-gray-500">
                      <BellSlashIcon className="size-6" />
                    </span>
                    <p className="mt-4 text-base font-semibold text-gray-950">No notifications</p>
                    <p className="mt-1 text-sm text-gray-500">Please check again later.</p>
                  </div>
                ) : (
                  <ul className="divide-y divide-gray-100">
                    {items.map((n) => {
                      const Icon = ICONS[n.icon as keyof typeof ICONS] ?? BellIcon;
                      return (
                        <li key={n.id} className={cx("relative flex gap-3 px-6 py-4", !n.read && "bg-gray-50 before:absolute before:inset-y-0 before:start-0 before:w-0.5 before:bg-primary-600")}>
                          <Icon className={cx("mt-0.5 size-6 shrink-0", TONES[n.icon] ?? "text-gray-400")} aria-hidden />
                          <button type="button" onClick={() => openItem(n)} className="min-w-0 flex-1 text-start">
                            <p className="text-sm font-medium text-gray-950">{n.title}</p>
                            {n.body && <p className="mt-0.5 line-clamp-3 text-sm text-gray-500">{n.body}</p>}
                            <p className="mt-1 text-sm text-gray-500" title={new Date(n.at).toLocaleString("en-IN")}>{ago(new Date(n.at))}</p>
                          </button>
                          <button type="button" onClick={() => act(() => bellDelete(n.id))} className="-m-1.5 h-fit rounded-lg p-1.5 text-gray-400 hover:text-gray-500" aria-label="Remove">
                            <XMarkIcon className="size-5" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          </dialog>,
          document.body,
        )}
    </>
  );
}
