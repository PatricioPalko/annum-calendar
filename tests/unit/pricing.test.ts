import { describe, expect, it } from "vitest";

import {
  CUSTOM_QUANTITY_VALUE,
  getCalendarPrice,
  getQuantityOptionFromQuantity,
  orderableCalendarTypesValues,
} from "@/app/types/types";
import { getDeliveryPrice } from "@/helpers/delivery";
import { getDiscountAmount } from "@/helpers/discount-codes";
import { findDiscountCode } from "@/lib/discount-codes";

/** Same call shape as app/api/orders/route.ts uses for the server-side price. */
function priceFor(type: (typeof orderableCalendarTypesValues)[number], quantity: number) {
  const quantityOption = getQuantityOptionFromQuantity(quantity);

  return getCalendarPrice({
    type,
    quantityOption,
    customQuantity:
      quantityOption === CUSTOM_QUANTITY_VALUE ? quantity : undefined,
  }).totalPrice;
}

/**
 * Cents Postgres stores for a JS number sent through PostgREST into a
 * numeric(10,2) column: exact decimal of the serialized number, rounded half
 * away from zero.
 */
function postgresNumeric2Cents(value: number) {
  const [integerPart, fraction = ""] = String(value).split(".");
  const digits = `${fraction}000`;
  // Order totals stay far below Number.MAX_SAFE_INTEGER cents.
  let cents = Number(`${integerPart}${digits.slice(0, 2)}`);

  if (Number(digits[2]) >= 5 && digits.slice(2).replace(/0+$/, "") !== "") {
    cents += 1;
  }

  return cents;
}

describe("getCalendarPrice", () => {
  // Expected totals derived by hand from the price table in app/types/types.ts:
  // 1–2 pcs at the single price, 3–4 at the 3-pack unit price, 5+ at the 5-pack unit price.
  it.each([
    ["basic", 1, 23],
    ["basic", 2, 46],
    ["basic", 3, 63],
    ["basic", 4, 84],
    ["basic", 5, 95],
    ["basic", 6, 114],
    ["basic", 10, 190],
    ["basic", 200, 3800],
    ["premium", 1, 27],
    ["premium", 2, 54],
    ["premium", 3, 75],
    ["premium", 4, 100],
    ["premium", 5, 115],
    ["premium", 6, 138],
    ["premium", 10, 230],
    ["premium", 200, 4600],
    ["memory", 1, 49],
    ["memory", 2, 98],
    ["memory", 3, 135],
    ["memory", 4, 180],
    ["memory", 5, 195],
    ["memory", 6, 234],
    ["memory", 10, 390],
    ["memory", 200, 7800],
  ] as const)("%s × %i costs %d €", (type, quantity, expected) => {
    expect(priceFor(type, quantity)).toBeCloseTo(expected, 2);
  });

  it("returns no price when the custom quantity is missing", () => {
    expect(
      getCalendarPrice({ type: "premium", quantityOption: CUSTOM_QUANTITY_VALUE })
        .totalPrice,
    ).toBeNull();
  });
});

describe("discounts and delivery", () => {
  it("applies ANNUM20 as 20 % of the goods price", () => {
    const discount = getDiscountAmount(83.7, findDiscountCode("ANNUM20"));

    expect(discount.isValid).toBe(true);
    expect(discount.discountAmount).toBe(16.74);
    // Float subtraction; the numeric(10,2) column stores 66.96 (see below).
    expect(discount.finalPrice).toBeCloseTo(66.96, 2);
  });

  it("normalizes case and whitespace of the code", () => {
    const discount = getDiscountAmount(49, findDiscountCode("  annum20 "));

    expect(discount.isValid).toBe(true);
    expect(discount.code).toBe("ANNUM20");
    expect(discount.discountAmount).toBeCloseTo(9.8, 2);
    expect(discount.finalPrice).toBeCloseTo(39.2, 2);
  });

  it("ignores unknown codes without changing the price", () => {
    expect(findDiscountCode("NOPE")).toBeNull();
    expect(getDiscountAmount(100, findDiscountCode("NOPE"))).toMatchObject({
      isValid: false,
      discountAmount: 0,
      finalPrice: 100,
    });
  });

  it("no longer accepts the retired ANNUM10 and RODINA15 codes", () => {
    expect(findDiscountCode("ANNUM10")).toBeNull();
    expect(findDiscountCode("RODINA15")).toBeNull();
  });

  it("charges nothing for personal pickup", () => {
    expect(getDeliveryPrice()).toBe(0);
  });
});

describe("price consistency between the order route and the database", () => {
  it("stores a positive total with exact cents for all orderable combinations", () => {
    const mismatches: string[] = [];
    let combinations = 0;

    for (const type of orderableCalendarTypesValues) {
      for (let quantity = 1; quantity <= 200; quantity++) {
        for (const code of [undefined, "ANNUM20"]) {
          combinations++;

          const goods = priceFor(type, quantity);
          const discount = getDiscountAmount(goods, findDiscountCode(code));
          // Same expression as app/api/orders/route.ts (finalTotalPrice).
          const total = discount.finalPrice! + getDeliveryPrice();

          // Cents shown in the order email (formatPrice) and the admin.
          const displayedCents = Math.round(total * 100);
          // Value stored in orders.total_price (numeric(10,2)).
          const storedCents = postgresNumeric2Cents(total);

          if (total <= 0 || displayedCents !== storedCents) {
            mismatches.push(`${type} × ${quantity} ${code ?? "-"}: ${total}`);
          }
        }
      }
    }

    expect(combinations).toBe(1200);
    expect(mismatches).toEqual([]);
  });
});
