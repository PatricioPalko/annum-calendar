import { createBrowserClient, parse, serialize } from "@supabase/ssr";

import {
  applySessionOnly,
  SESSION_ONLY_COOKIE,
} from "@/lib/supabase/session-cookies";

type CreateSupabaseBrowserClientOptions = {
  /** Set on sign-in only; other callers keep the stored preference. */
  rememberMe?: boolean;
};

function readDocumentCookies() {
  const parsed = parse(document.cookie);

  return Object.entries(parsed).map(([name, value]) => ({
    name,
    value: value ?? "",
  }));
}

function rememberSignInPreference(rememberMe: boolean) {
  // Without "Ostať prihlásený" the marker lives for the browser session;
  // with it, the marker is deleted.
  document.cookie = serialize(SESSION_ONLY_COOKIE, "1", {
    path: "/",
    sameSite: "lax",
    secure: window.location.protocol === "https:",
    ...(rememberMe ? { maxAge: 0 } : {}),
  });
}

export function createSupabaseBrowserClient(
  options: CreateSupabaseBrowserClientOptions = {},
) {
  if (typeof window !== "undefined" && options.rememberMe !== undefined) {
    rememberSignInPreference(options.rememberMe);
  }

  // The session always lives in cookies, so the server sees it either way
  // (proxy.ts and requireAdmin); only their lifetime follows the preference.
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return readDocumentCookies();
        },
        setAll(cookiesToSet) {
          const sessionOnly =
            parse(document.cookie)[SESSION_ONLY_COOKIE] === "1";

          cookiesToSet.forEach(({ name, value, options }) => {
            document.cookie = serialize(
              name,
              value,
              applySessionOnly(options, sessionOnly),
            );
          });
        },
      },
    },
  );
}
