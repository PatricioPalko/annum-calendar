import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import {
  applySessionOnly,
  SESSION_ONLY_COOKIE,
} from "@/lib/supabase/session-cookies";

export async function createSupabaseServerClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          const sessionOnly =
            cookieStore.get(SESSION_ONLY_COOKIE)?.value === "1";

          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(
                name,
                value,
                applySessionOnly(options, sessionOnly),
              );
            });
          } catch {
            // Server Component cannot always set cookies.
          }
        },
      },
    },
  );
}
