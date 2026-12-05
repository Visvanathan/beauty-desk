import { appRoute } from "@/modules/mobile/api";
import { businessSummary } from "@/modules/insights/summary";

/** The founder dashboard's numbers: ?period=today|week|month|last_month|fy|custom (&from=&to=). Needs "Dashboard money". */
export const GET = appRoute("dashboard.view", async ({ me, url }) =>
  businessSummary(me, url.searchParams.get("period") ?? "month", { from: url.searchParams.get("from"), to: url.searchParams.get("to") }),
);
