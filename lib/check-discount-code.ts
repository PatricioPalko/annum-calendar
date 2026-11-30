import type { DiscountCode } from "@/helpers/discount-codes";

export type DiscountCodeCheckResult =
  | { status: "valid"; discount: DiscountCode }
  | { status: "invalid" }
  | { status: "rate_limited" }
  | { status: "error" };

/** Asks the server whether a discount code exists; the codes stay there. */
export async function checkDiscountCode(
  code: string,
): Promise<DiscountCodeCheckResult> {
  try {
    const response = await fetch("/api/discount-codes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ code }),
    });

    if (response.status === 429) {
      return { status: "rate_limited" };
    }

    if (response.status === 400) {
      return { status: "invalid" };
    }

    if (!response.ok) {
      return { status: "error" };
    }

    const result = (await response.json()) as
      { valid: true; discount: DiscountCode } | { valid: false };

    return result.valid
      ? { status: "valid", discount: result.discount }
      : { status: "invalid" };
  } catch {
    return { status: "error" };
  }
}
