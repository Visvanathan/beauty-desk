import * as z from "zod";
import { createAppSession, requestIp } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { siteUrl } from "@/lib/site-url";
import { audit } from "@/modules/audit/log";
import { ApiError, body, json } from "@/modules/mobile/api";
import { consumePairingCode } from "@/modules/mobile/pairing";
import { userPayload } from "@/modules/mobile/user";

/** Pair the staff app with the code from Admin → Profile → Staff app: POST {code, device?} → {token, user}. */
export async function POST(request: Request) {
  const ip = await requestIp();
  const limit = await rateLimit(`app-pair:${ip ?? "local"}`, 10, 60);
  if (!limit.ok) return json({ message: "Too many tries. Wait a minute and get a new code." }, 429);
  try {
    const data = await body(request, z.object({ code: z.string().trim().min(1, "Enter the code from your profile page.").max(20), device: z.string().trim().max(80).optional() }));
    const staff = await consumePairingCode(data.code);
    if (!staff) return json({ message: "This code has expired or was already used. Get a new code on your profile page." }, 422);
    if (!staff.isActive) return json({ message: "This account is switched off." }, 403);
    const device = data.device || "Staff app";
    const token = await createAppSession(staff.id, device, ip);
    await audit({ staffId: staff.id, action: "staff_app.paired", entity: "staff", entityId: staff.id, changes: { device } });
    return json({ token, user: await userPayload(staff, await siteUrl()) });
  } catch (e) {
    if (e instanceof ApiError) return json({ message: e.message, errors: e.errors }, e.status);
    throw e;
  }
}
