import { describe, expect, it } from "vitest";
import { billNumber, billTotals, gstHalves, overlaps, personalise, servicePrice, servicePriceText, voucherCode } from "@/modules/parlour/rules";

describe("parlour bill totals", () => {
  it("adds lines with quantity and takes off the discount", () => {
    expect(billTotals([{ name: "Cut", price: 300, qty: 1 }, { name: "Wash", price: 150.5, qty: 2 }], 50)).toEqual({ subtotal: 601, memberDiscount: 0, discount: 50, gst: 0, total: 551, voucherUsed: 0, toPay: 551 });
  });
  it("caps the discount at the subtotal and ignores negatives", () => {
    expect(billTotals([{ name: "Cut", price: 300, qty: 1 }], 500).total).toBe(0);
    expect(billTotals([{ name: "Cut", price: 300, qty: 1 }], -10).discount).toBe(0);
  });
});

describe("parlour bill extras", () => {
  const facial = { name: "Facial", price: 1000, qty: 1, kind: "SERVICE" as const };
  it("takes the membership % off services only, before the desk's discount", () => {
    const t = billTotals([facial, { name: "6 facials", price: 5000, qty: 1, kind: "PACKAGE" }], 100, { memberPercent: 10 });
    expect(t).toMatchObject({ subtotal: 6000, memberDiscount: 100, discount: 100, total: 5800 });
  });
  it("works out GST inside the price or on top", () => {
    expect(billTotals([{ ...facial, price: 1180 }], 0, { gstRate: 18, gstInclusive: true })).toMatchObject({ gst: 180, total: 1180 });
    expect(billTotals([facial], 0, { gstRate: 18, gstInclusive: false })).toMatchObject({ gst: 180, total: 1180 });
  });
  it("charges no GST on a gift voucher sold", () => {
    expect(billTotals([facial, { name: "Gift voucher", price: 500, qty: 1, kind: "VOUCHER" }], 0, { gstRate: 18, gstInclusive: false })).toMatchObject({ gst: 180, total: 1680 });
  });
  it("pays with a voucher up to the total", () => {
    expect(billTotals([facial], 0, { voucherBalance: 300 })).toMatchObject({ voucherUsed: 300, toPay: 700 });
    expect(billTotals([facial], 0, { voucherBalance: 5000 })).toMatchObject({ voucherUsed: 1000, toPay: 0 });
  });
  it("a package session costs nothing", () => {
    expect(billTotals([{ name: "Facial (session)", price: 0, qty: 1, kind: "PACKAGE_USE" }], 0, { gstRate: 18 }).total).toBe(0);
  });
  it("splits GST into CGST and SGST that add up", () => {
    expect(gstHalves(180.01)).toEqual({ cgst: 90.01, sgst: 90 });
  });
});

it("makes readable voucher codes", () => {
  const code = voucherCode();
  expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
});

it("puts the first name in the marketing message", () => expect(personalise("Hi {name}!", "Anitha Raman")).toBe("Hi Anitha!"));

describe("parlour appointment overlap", () => {
  const at = (h: number, m = 0) => new Date(Date.UTC(2026, 0, 1, h, m));
  it("finds overlapping times", () => {
    expect(overlaps(at(10), at(11), at(10, 30), at(11, 30))).toBe(true);
    expect(overlaps(at(10), at(12), at(10, 30), at(11))).toBe(true);
  });
  it("lets back-to-back bookings through", () => {
    expect(overlaps(at(10), at(10, 30), at(10, 30), at(11))).toBe(false);
  });
});

it("numbers bills P-00001", () => expect(billNumber(12)).toBe("P-00012"));

describe("parlour service price", () => {
  it("uses the offer price when it is below the regular price", () => {
    expect(servicePrice({ price: "1200", offerPrice: "999" })).toEqual({ price: 999, regular: 1200, onOffer: true });
    expect(servicePriceText({ price: 1200, offerPrice: 999 })).toContain("was");
  });
  it("falls back to the regular price with no offer or an offer that isn't lower", () => {
    expect(servicePrice({ price: 600, offerPrice: null })).toEqual({ price: 600, regular: 600, onOffer: false });
    expect(servicePrice({ price: 600, offerPrice: 600 }).onOffer).toBe(false);
    expect(servicePrice({ price: 600, offerPrice: 0 })).toEqual({ price: 0, regular: 600, onOffer: true });
  });
});
