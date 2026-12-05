import * as z from "zod";
import { db } from "@/lib/db";
import { createBill } from "@/modules/parlour/actions";
import { servicePrice } from "@/modules/parlour/rules";
import { act, ApiError, appRoute, body, formOf } from "@/modules/mobile/api";

/**
 * Bill an appointment (`appointment_id`) or a walk-in (`phone`, `name`), through the dashboard's
 * bill action: membership discount, GST, the role's discount limit and gift vouchers apply as there.
 * Services are charged at their current price (the offer price when set); packages and memberships
 * are sold from the dashboard.
 */
export const POST = appRoute("parlour.edit", async ({ request }) => {
  const b = await body(
    request,
    z.object({
      appointment_id: z.number().int().positive().optional(),
      phone: z.string().max(30).optional(),
      name: z.string().max(120).optional(),
      items: z.array(z.object({ service_id: z.number().int().positive(), qty: z.number().int().min(1).max(99).default(1) })).min(1, "Add at least one service.").max(50),
      mode: z.enum(["CASH", "UPI", "CARD"]),
      discount: z.number().min(0).max(1_000_000).optional(),
      voucher: z.string().max(40).optional(),
    }),
  );
  if (!b.appointment_id && !b.phone) throw new ApiError(422, "Give the appointment or the client's phone.", { phone: ["Enter the client's phone"] });
  const services = await db.parlourService.findMany({ where: { id: { in: b.items.map((i) => i.service_id) }, isActive: true } });
  const lines = b.items.map((i) => {
    const s = services.find((x) => x.id === i.service_id);
    if (!s) throw new ApiError(422, "One of the services is no longer offered.");
    return { kind: "SERVICE", name: s.name, price: servicePrice(s).price, qty: i.qty, ref: s.id };
  });
  const r = await act(() =>
    createBill(undefined, formOf({ appointmentId: b.appointment_id, phone: b.phone, name: b.name, mode: b.mode, discount: b.discount, voucher: b.voucher, lines: JSON.stringify(lines) })),
  );
  const billId = Number(r.redirect?.split("/").pop()) || null;
  const bill = billId ? await db.parlourBill.findUnique({ where: { id: billId }, select: { id: true, total: true } }) : null;
  return { ok: true, message: bill ? `Bill P-${bill.id} saved.` : r.message, bill: bill && { id: bill.id, number: `P-${bill.id}`, total: Number(bill.total) } };
});
