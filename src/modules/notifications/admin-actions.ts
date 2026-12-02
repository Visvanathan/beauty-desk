"use server";

import { db } from "@/lib/db";
import { requireStaff } from "@/modules/team/access";

/** The bell in the admin top bar: the signed-in staff member's own notifications. */

export type BellItem = { id: number; title: string; body: string | null; icon: string; url: string | null; read: boolean; at: string };

export async function bellUnread(): Promise<number> {
  const staff = await requireStaff();
  return db.staffNotification.count({ where: { staffId: staff.id, readAt: null } });
}

export async function bellList(): Promise<{ items: BellItem[]; unread: number }> {
  const staff = await requireStaff();
  const [rows, unread] = await Promise.all([
    db.staffNotification.findMany({ where: { staffId: staff.id }, orderBy: { id: "desc" }, take: 50 }),
    db.staffNotification.count({ where: { staffId: staff.id, readAt: null } }),
  ]);
  return {
    unread,
    items: rows.map((r) => ({ id: r.id, title: r.title, body: r.body, icon: r.icon, url: r.url, read: r.readAt !== null, at: r.createdAt.toISOString() })),
  };
}

export async function bellMarkRead(id: number): Promise<void> {
  const staff = await requireStaff();
  await db.staffNotification.updateMany({ where: { id, staffId: staff.id, readAt: null }, data: { readAt: new Date() } });
}

export async function bellMarkAllRead(): Promise<void> {
  const staff = await requireStaff();
  await db.staffNotification.updateMany({ where: { staffId: staff.id, readAt: null }, data: { readAt: new Date() } });
}

export async function bellDelete(id: number): Promise<void> {
  const staff = await requireStaff();
  await db.staffNotification.deleteMany({ where: { id, staffId: staff.id } });
}

export async function bellClear(): Promise<void> {
  const staff = await requireStaff();
  await db.staffNotification.deleteMany({ where: { staffId: staff.id } });
}
