import type { CookieOptions } from "@supabase/ssr";

/**
 * Set (as a browser-session cookie) when an admin signs in without
 * "Ostať prihlásený". Holds no secret, only the preference.
 */
export const SESSION_ONLY_COOKIE = "annum-admin-session-only";

/**
 * @supabase/ssr always writes auth cookies with a 400-day max age. Without
 * "Ostať prihlásený" they lose max age and expiry, so they end with the
 * browser session. Deletions (max age 0 or a past expiry) stay unchanged.
 */
export function applySessionOnly(
  options: CookieOptions,
  sessionOnly: boolean,
): CookieOptions {
  const isDeletion =
    options.maxAge === 0 ||
    (options.expires !== undefined && options.expires.getTime() <= Date.now());

  if (!sessionOnly || isDeletion) {
    return options;
  }

  const { maxAge, expires, ...sessionOptions } = options;
  void maxAge;
  void expires;

  return sessionOptions;
}
