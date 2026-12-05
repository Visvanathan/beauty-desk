import { describe, expect, it } from "vitest";
import { billNumber, billTotals, overlaps, servicePrice, servicePriceText } from "@/modules/parlour/rules";

describe("parlour bill totals", () => {
  it("adds lines with quantity and takes off the discount", () => {
    expect(billTotals([{ name: "Cut", price: 300, qty: 1 }, { name: "Wash", price: 150.5, qty: 2 }], 50)).toEqual({ subtotal: 601, discount: 50, total: 551 });
  });
  it("caps the discount at the subtotal and ignores negatives", () => {
    expect(billTotals([{ name: "Cut", price: 300, qty: 1 }], 500).total).toBe(0);
    expect(billTotals([{ name: "Cut", price: 300, qty: 1 }], -10).discount).toBe(0);
  });
});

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
