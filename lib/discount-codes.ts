import {
  normalizeDiscountCode,
  type DiscountCode,
} from "@/helpers/discount-codes";

// Server only: importing this module from client code would ship the codes to
// the browser. The order form checks codes via POST /api/discount-codes.
const discountCodes: DiscountCode[] = [
  {
    code: "ANNUM20",
    type: "percent",
    value: 20,
  },
];

export function findDiscountCode(code?: string | null): DiscountCode | null {
  const normalizedCode = normalizeDiscountCode(code);

  if (!normalizedCode) {
    return null;
  }

  return discountCodes.find((item) => item.code === normalizedCode) ?? null;
}
