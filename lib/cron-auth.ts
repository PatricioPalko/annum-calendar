import crypto from "node:crypto";

/**
 * `Authorization: Bearer <CRON_SECRET>` check for operator-only endpoints
 * (scheduled jobs, deep health check). Compared timing-safe.
 */
export function hasCronSecret(request: Request, secret: string) {
  const header = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;

  // Hash both sides so timingSafeEqual gets equal-length buffers.
  const digest = (value: string) =>
    crypto.createHash("sha256").update(value).digest();

  return crypto.timingSafeEqual(digest(header), digest(expected));
}
