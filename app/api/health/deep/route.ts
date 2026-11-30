import { NextResponse } from "next/server";

import { hasCronSecret } from "@/lib/cron-auth";
import {
  isOrderFlowHealthy,
  runHealthChecks,
} from "@/lib/health-checks";

export const runtime = "nodejs";

/**
 * Operator-only: reports the database, storage and email configuration, so
 * it needs `Authorization: Bearer <CRON_SECRET>`. `/api/health` stays public.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();

  if (!secret) {
    console.error("HEALTH_CONFIG_ERROR:", { missing: "CRON_SECRET" });

    return NextResponse.json(
      { message: "Not configured." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!hasCronSecret(request, secret)) {
    return NextResponse.json(
      { message: "Unauthorized." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const checks = await runHealthChecks();
  const ok = isOrderFlowHealthy(checks);

  return NextResponse.json(
    {
      ok,
      service: "annum-calendar",
      checkedAt: new Date().toISOString(),
      checks,
    },
    {
      status: ok ? 200 : 503,
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
