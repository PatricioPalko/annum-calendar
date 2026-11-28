import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

import {
  applySessionOnly,
  SESSION_ONLY_COOKIE,
} from "@/lib/supabase/session-cookies";

type CookieToSet = { name: string; value: string; options: Record<string, unknown> };
type CookieMethods = {
  getAll: () => unknown;
  setAll: (cookies: CookieToSet[]) => void;
};

const mocks = await vi.hoisted(async () => {
  const { vi: hoistedVi } = await import("vitest");

  return {
    /** Auth cookies @supabase/ssr writes on a token refresh (400-day max age). */
    refreshedCookies: [] as CookieToSet[],
    cookieStore: {
      values: new Map<string, string>(),
      set: hoistedVi.fn(),
    },
  };
});

// Stands in for the library: refreshing the session writes the auth cookies
// through the cookie methods the app passes in.
vi.mock("@supabase/ssr", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@supabase/ssr")>()),
  createServerClient: (_url: string, _key: string, options: { cookies: CookieMethods }) => ({
    auth: {
      getUser: async () => {
        options.cookies.setAll(mocks.refreshedCookies);
        return { data: { user: { email: "admin@example.com" } }, error: null };
      },
    },
  }),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...mocks.cookieStore.values].map(([name, value]) => ({ name, value })),
    get: (name: string) => {
      const value = mocks.cookieStore.values.get(name);
      return value === undefined ? undefined : { name, value };
    },
    set: mocks.cookieStore.set,
  }),
}));

const { createSupabaseServerClient } = await import("@/lib/supabase/server");
const { proxy } = await import("@/proxy");

const PERSISTENT = { path: "/", sameSite: "lax" as const, httpOnly: false, maxAge: 400 * 24 * 60 * 60 };

beforeEach(() => {
  process.env.ADMIN_EMAILS = "admin@example.com";
  mocks.refreshedCookies.splice(0, mocks.refreshedCookies.length, {
    name: "sb-example-auth-token",
    value: "token",
    options: { ...PERSISTENT },
  });
  mocks.cookieStore.values.clear();
  mocks.cookieStore.set.mockReset();
});

describe("applySessionOnly (admin \"Ostať prihlásený\")", () => {
  it("keeps the library's persistent cookie when the admin stays signed in", () => {
    expect(applySessionOnly(PERSISTENT, false)).toEqual(PERSISTENT);
  });

  it("drops max age and expiry otherwise, so the cookie ends with the browser session", () => {
    expect(
      applySessionOnly({ ...PERSISTENT, expires: new Date(Date.now() + 60_000) }, true),
    ).toEqual({ path: "/", sameSite: "lax", httpOnly: false });
  });

  it("keeps deletions working", () => {
    expect(applySessionOnly({ path: "/", maxAge: 0 }, true)).toEqual({ path: "/", maxAge: 0 });

    const past = new Date(Date.now() - 1000);
    expect(applySessionOnly({ path: "/", expires: past }, true)).toEqual({ path: "/", expires: past });
  });
});

describe("server client cookie refresh", () => {
  it("writes persistent auth cookies when the admin chose to stay signed in", async () => {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.getUser();

    expect(mocks.cookieStore.set).toHaveBeenCalledWith("sb-example-auth-token", "token", PERSISTENT);
  });

  it("writes browser-session auth cookies without \"Ostať prihlásený\"", async () => {
    mocks.cookieStore.values.set(SESSION_ONLY_COOKIE, "1");

    const supabase = await createSupabaseServerClient();
    await supabase.auth.getUser();

    expect(mocks.cookieStore.set).toHaveBeenCalledWith("sb-example-auth-token", "token", {
      path: "/",
      sameSite: "lax",
      httpOnly: false,
    });
  });
});

describe("proxy cookie refresh", () => {
  function adminRequest(cookie?: string) {
    return new NextRequest("https://www.annum.sk/admin", {
      headers: cookie ? { cookie } : {},
    });
  }

  it("keeps the persistent lifetime on refresh", async () => {
    const response = await proxy(adminRequest());

    expect(response.headers.get("set-cookie")).toMatch(/sb-example-auth-token=token;.*Max-Age=34560000/i);
  });

  it("keeps the browser-session lifetime on refresh", async () => {
    const response = await proxy(adminRequest(`${SESSION_ONLY_COOKIE}=1`));
    const setCookie = response.headers.get("set-cookie") ?? "";

    expect(setCookie).toContain("sb-example-auth-token=token");
    expect(setCookie).not.toMatch(/Max-Age|Expires/i);
  });
});
