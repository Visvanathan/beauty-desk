import { db } from "@/lib/db";
import { appRoute } from "@/modules/mobile/api";

/** Sign this phone out: its token stops working (it also disappears from My devices). */
export const POST = appRoute(null, async ({ me }) => {
  await db.session.deleteMany({ where: { id: me.sessionId, staffId: me.id } });
  return { ok: true };
});
