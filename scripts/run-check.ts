import { loadEnvConfig } from "@next/env";

/** Loads .env.local the way `next dev` does, runs a check, and exits 1 on failure. */
export async function runCheck(name: string, check: () => Promise<void>) {
  loadEnvConfig(process.cwd(), true);
  try {
    await check();
    console.log(`\nPASS: ${name}`);
  } catch (error) {
    console.error(`\nFAIL: ${name}`);
    console.error(error instanceof Error ? error.message : error);
    // Network errors such as "fetch failed" keep the real reason in `cause`.
    if (error instanceof Error && error.cause) console.error(error.cause);
    process.exitCode = 1;
  }
}
