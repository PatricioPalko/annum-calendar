import { describe, expect, it } from "vitest";

import nextConfig from "@/next.config";

async function getCsp() {
  const rules = (await nextConfig.headers?.()) ?? [];
  const header = rules
    .flatMap((rule) => rule.headers)
    .find((item) => item.key === "Content-Security-Policy");

  return header?.value ?? "";
}

describe("next.config security headers (L-6)", () => {
  it("sends a CSP that blocks framing, plugins and foreign scripts", async () => {
    const csp = await getCsp();

    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
  });

  it("allows only the approved third parties", async () => {
    const scriptSrc = (await getCsp()).split("; ").find((directive) => directive.startsWith("script-src"));

    expect(scriptSrc).toBe(
      "script-src 'self' 'unsafe-inline' https://*.cookiebot.com https://*.cookiebot.eu https://www.googletagmanager.com https://challenges.cloudflare.com",
    );
  });

  it("lets the browser upload photos to the project's Supabase", async () => {
    const connectSrc = (await getCsp()).split("; ").find((directive) => directive.startsWith("connect-src"));

    expect(connectSrc).toContain("https://example.supabase.co");
  });
});

describe("next.config redirects for removed pages", () => {
  it.each(["/obchodne-podmienky", "/ochrana-osobnych-udajov", "/pre-firmy"])(
    "sends %s from older emails to the home page, temporarily",
    async (source) => {
      const redirects = (await nextConfig.redirects?.()) ?? [];

      expect(redirects).toContainEqual({ source, destination: "/", permanent: false });
    },
  );
});
