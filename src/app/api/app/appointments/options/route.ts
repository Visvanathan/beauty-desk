import { db } from "@/lib/db";
import { parlourStylists } from "@/modules/parlour/service";
import { appRoute } from "@/modules/mobile/api";

/** Services and staff for the app's booking form. */
export const GET = appRoute("parlour.view", async () => {
  const [services, staff] = await Promise.all([
    db.parlourService.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, price: true, offerPrice: true, durationMin: true } }),
    parlourStylists(),
  ]);
  return {
    services: services.map((s) => ({ id: s.id, name: s.name, price: Number(s.price), offer_price: s.offerPrice === null ? null : Number(s.offerPrice), duration_min: s.durationMin })),
    staff,
  };
});
