/**
 * Discount math, shared by the order route and the order form. The codes
 * themselves live only on the server (`lib/discount-codes.ts`); the form gets
 * a code's terms from `POST /api/discount-codes` after the customer applies it.
 */
export type DiscountCode = {
  code: string;
  type: "percent" | "fixed";
  value: number;
};

export function normalizeDiscountCode(value?: string | null) {
  return value?.trim().toUpperCase() ?? "";
}

export function getDiscountAmount(
  totalPrice: number | null,
  discount: DiscountCode | null | undefined,
) {
  if (totalPrice === null) {
    return {
      code: discount?.code ?? "",
      isValid: false,
      discountAmount: 0,
      finalPrice: null,
    };
  }

  if (!discount) {
    return {
      code: "",
      isValid: false,
      discountAmount: 0,
      finalPrice: totalPrice,
    };
  }

  const rawAmount =
    discount.type === "percent"
      ? totalPrice * (discount.value / 100)
      : discount.value;

  const discountAmount = Math.min(
    Math.round(rawAmount * 100) / 100,
    totalPrice,
  );

  return {
    code: discount.code,
    isValid: true,
    discountAmount,
    finalPrice: Math.max(totalPrice - discountAmount, 0),
  };
}
