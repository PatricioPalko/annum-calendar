import { NextResponse } from "next/server";
import { z } from "zod";

import { findDiscountCode } from "@/lib/discount-codes";
import {
  consumeRateLimit,
  getClientIp,
  rateLimitResponse,
} from "@/lib/rate-limit";

// Enough for typos, too few to guess codes by trying.
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX = 20;

const bodySchema = z.object({
  code: z.string().trim().min(1).max(40),
});

/**
 * Checks a discount code for the order form, so the codes never ship in the
 * browser bundle. POST /api/orders applies the code again on its own.
 */
export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rate = await consumeRateLimit("discount-code", ip, {
    windowMs: RATE_LIMIT_WINDOW_MS,
    max: RATE_LIMIT_MAX,
  });

  if (!rate.ok) {
    const limited = rateLimitResponse(rate.retryAfterMs);

    return NextResponse.json(
      { message: limited.message },
      { status: limited.status, headers: limited.headers },
    );
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { message: "Neplatná požiadavka." },
      { status: 400 },
    );
  }

  const parsed = bodySchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      {
        message: "Neplatný zľavový kód.",
        errors: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  const discount = findDiscountCode(parsed.data.code);

  return NextResponse.json(
    discount ? { valid: true, discount } : { valid: false },
    { headers: { "Cache-Control": "no-store" } },
  );
}
