import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = await vi.hoisted(async () => {
  const { vi: hoistedVi } = await import("vitest");

  return { consumeRateLimit: hoistedVi.fn() };
});

vi.mock("@/lib/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/rate-limit")>()),
  consumeRateLimit: mocks.consumeRateLimit,
}));

const { POST } = await import("@/app/api/discount-codes/route");

function check(body: unknown) {
  return POST(
    new Request("https://www.annum.sk/api/discount-codes", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.1" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  mocks.consumeRateLimit.mockReset().mockResolvedValue({ ok: true, remaining: 19, retryAfterMs: 0 });
});

describe("POST /api/discount-codes (M-8)", () => {
  it("returns the terms of a valid code, normalizing case and spaces", async () => {
    const response = await check({ code: "  annum20 " });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      valid: true,
      discount: { code: "ANNUM20", type: "percent", value: 20 },
    });
  });

  it.each(["NOPE", "ANNUM10", "RODINA15"])("rejects the unknown or retired code %s", async (code) => {
    const response = await check({ code });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ valid: false });
  });

  it("returns 429 when rate limited, before checking the code", async () => {
    mocks.consumeRateLimit.mockResolvedValue({ ok: false, remaining: 0, retryAfterMs: 60_000 });

    const response = await check({ code: "ANNUM20" });

    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ message: "Príliš veľa pokusov. Skúste to prosím neskôr." });
  });

  it("returns 400 for a malformed body", async () => {
    expect((await check("{not json")).status).toBe(400);
    expect((await check({ code: "" })).status).toBe(400);
    expect((await check({ code: "X".repeat(41) })).status).toBe(400);
  });
});
