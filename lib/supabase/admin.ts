import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getEnv } from "@/lib/env";

/**
 * Bypasses row level security. Use only after checking the user, to call the
 * database functions (passing the id from the verified session) and storage, or
 * to name the actors in log rows the user can already read (lib/log/query.ts).
 */
export function createAdminClient() {
  const env = getEnv();
  return createClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
