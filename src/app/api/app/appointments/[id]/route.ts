import * as z from "zod";
import { answerRequest, setAppointmentStatus } from "@/modules/parlour/actions";
import { act, appRoute, body, intParam } from "@/modules/mobile/api";

/** Confirm or decline a website request; cancel or mark no-show a booked appointment. */
export const PATCH = appRoute<{ id: string }>("parlour.edit", async ({ request }, { id }) => {
  const appointmentId = intParam(id);
  const { action } = await body(request, z.object({ action: z.enum(["confirm", "decline", "cancel", "no_show"]) }));
  if (action === "confirm" || action === "decline") return act(() => answerRequest(appointmentId, action === "confirm"));
  return act(() => setAppointmentStatus(appointmentId, action === "cancel" ? "CANCELLED" : "NO_SHOW"));
});
