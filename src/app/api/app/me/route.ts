import { siteUrl } from "@/lib/site-url";
import { appRoute } from "@/modules/mobile/api";
import { userPayload } from "@/modules/mobile/user";

export const GET = appRoute(null, async ({ me }) => ({ user: await userPayload(me, await siteUrl()) }));
