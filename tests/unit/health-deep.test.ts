import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = await vi.hoisted(async () => {
  const { vi: hoistedVi } = await import("vitest");

  return { runHealthChecks: hoistedVi.fn() };
});

vi.mock("@/lib/health-checks", () => ({
  runHealthChecks: mocks.runHealthChecks,
  isOrderFlowHealthy: () => true,
}));

const { GET } = await import("@/app/api/health/deep/route");

function deepHealth(authorization?: string) {
  return GET(
    new Request("https://www.annum.sk/api/health/deep", {
      headers: authorization ? { authorization } : {},
    }),
  );
}

afterEach(() => {
  delete process.env.CRON_SECRET;
  mocks.runHealthChecks.mockReset();
});

describe("GET /api/health/deep (L-5)", () => {
  it("rejects requests without the operator secret, before running any check", async () => {
    process.env.CRON_SECRET = "vitest-cron-secret";

    expect((await deepHealth()).status).toBe(401);
    expect((await deepHealth("Bearer wrong")).status).toBe(401);
    expect(mocks.runHealthChecks).not.toHaveBeenCalled();
  });

  it("returns the checks with the operator secret", async () => {
    process.env.CRON_SECRET = "vitest-cron-secret";
    mocks.runHealthChecks.mockResolvedValue({ database: "ok", storage: "ok", resend: "ok" });

    const response = await deepHealth("Bearer vitest-cron-secret");

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      checks: { database: "ok", storage: "ok", resend: "ok" },
    });
  });

  it("stays closed when the secret is not configured", async () => {
    const response = await deepHealth("Bearer ");

    expect(response.status).toBe(503);
    expect(mocks.runHealthChecks).not.toHaveBeenCalled();
  });
});
