import * as z from "zod";
import { db } from "@/lib/db";
import { appRoute, body } from "@/modules/mobile/api";

/** The bell: the latest 50 notifications and the unread count. */
export const GET = appRoute(null, async ({ me }) => {
  const [rows, unread] = await Promise.all([
    db.staffNotification.findMany({ where: { staffId: me.id }, orderBy: { id: "desc" }, take: 50 }),
    db.staffNotification.count({ where: { staffId: me.id, readAt: null } }),
  ]);
  return { unread, data: rows.map((r) => ({ id: r.id, title: r.title, body: r.body, icon: r.icon, url: r.url, read: r.readAt !== null, at: r.createdAt.toISOString() })) };
});

/** Mark one ({id}) or all ({}) as read. */
export const POST = appRoute(null, async ({ me, request }) => {
  const { id } = await body(request, z.object({ id: z.number().int().positive().optional() }));
  await db.staffNotification.updateMany({ where: { staffId: me.id, readAt: null, ...(id && { id }) }, data: { readAt: new Date() } });
  return { ok: true };
});
