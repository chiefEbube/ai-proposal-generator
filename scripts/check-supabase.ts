// Throwaway check: both Supabase keys work and have the right level of access.
import { createClient } from "@supabase/supabase-js";
import { parseEnv } from "../lib/env-schema";
import { runCheck } from "./run-check";

runCheck("Supabase", async () => {
  const env = parseEnv(process.env, [
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
  ]);
  const url = env.NEXT_PUBLIC_SUPABASE_URL;

  const response = await fetch(new URL("/auth/v1/settings", url), {
    headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(
      `NEXT_PUBLIC_SUPABASE_ANON_KEY was rejected (HTTP ${response.status}): ${await response.text()}`,
    );
  }
  console.log("Publishable key accepted.");

  const settings = (await response.json()) as { disable_signup?: boolean };
  if (settings.disable_signup !== true) {
    console.warn("Note: public sign-up is still on. PLAN.md requires it off.");
  }

  // Listing users needs elevated access, so this proves the secret key works.
  const admin = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1 });
  if (error) {
    throw new Error(`SUPABASE_SERVICE_ROLE_KEY failed: ${error.message}`);
  }
  console.log("Secret key accepted with admin access.");
});
