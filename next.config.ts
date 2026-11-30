import type { NextConfig } from "next";

import { SITE_URL } from "./lib/seo";

/** Browser uploads (signed URLs) and admin sign-in talk to Supabase directly. */
function getSupabaseOrigin() {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").origin;
  } catch {
    return "https://*.supabase.co";
  }
}

// Third parties: Cookiebot (consent), GA4 (after statistics consent),
// Cloudflare Turnstile (order form). Add any new origin here. No nonces: they
// would force every page to render dynamically, so inline scripts that
// Next.js and the GA bootstrap need stay allowed.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""} https://*.cookiebot.com https://*.cookiebot.eu https://www.googletagmanager.com https://challenges.cloudflare.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data: https://*.cookiebot.com https://*.cookiebot.eu https://*.google-analytics.com https://*.googletagmanager.com",
  "font-src 'self' data:",
  `connect-src 'self' ${getSupabaseOrigin()} https://*.cookiebot.com https://*.cookiebot.eu https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com`,
  "frame-src https://*.cookiebot.com https://*.cookiebot.eu https://challenges.cloudflare.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  // Not listed in search engines (orders from family and friends only).
  // robots.txt must keep allowing crawling, or crawlers never see this header
  // and already indexed pages stay in results.
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: {
    formats: ["image/avif", "image/webp"],
  },
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "annum.sk" }],
        destination: `${SITE_URL}/:path*`,
        permanent: true,
      },
      // Removed pages still linked from older order emails. Temporary, so
      // browsers don't cache the redirect if a page comes back.
      ...["/obchodne-podmienky", "/ochrana-osobnych-udajov", "/pre-firmy"].map(
        (source) => ({ source, destination: "/", permanent: false }),
      ),
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
