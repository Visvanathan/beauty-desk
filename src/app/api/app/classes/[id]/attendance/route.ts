import * as z from "zod";
import { closeAttendance, markRestPresent, saveMark, startAttendance } from "@/modules/attendance/actions";
import { act, appRoute, body, formOf, intParam } from "@/modules/mobile/api";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start") }),
  z.object({ action: z.literal("close") }),
  z.object({ action: z.literal("all_present") }),
  z.object({
    action: z.literal("mark"),
    enrolment_id: z.number().int().positive(),
    status: z.enum(["PRESENT", "LATE", "ABSENT", "LEAVE", "EXCUSED"]),
    /** needed when the register is already closed */
    reason: z.string().max(300).optional(),
  }),
]);

/**
 * The register, through the dashboard's own actions: start, mark one student, mark everyone
 * left as present, close (absent alerts go out as on the dashboard).
 */
export const POST = appRoute<{ id: string }>("attendance.edit", async ({ request }, { id }) => {
  const sessionId = intParam(id);
  const b = await body(request, Body);
  if (b.action === "start") return act(() => startAttendance(sessionId));
  if (b.action === "close") return act(() => closeAttendance(sessionId));
  if (b.action === "all_present") return act(() => markRestPresent(sessionId));
  return act(() => saveMark(sessionId, b.enrolment_id, undefined, formOf({ status: b.status, reason: b.reason })));
});
