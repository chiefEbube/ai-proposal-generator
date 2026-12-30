import { z } from "zod";

type EnvSource = Record<string, string | undefined>;

/** True for a Supabase key that bypasses row level security (new or legacy format). */
function isElevatedSupabaseKey(key: string): boolean {
  if (key.startsWith("sb_secret_")) return true;
  const payload = key.split(".")[1];
  if (!payload) return false;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return claims?.role === "service_role";
  } catch {
    return false;
  }
}

export const envSchema = z.object({
  ANTHROPIC_API_KEY: z.string(),
  ANTHROPIC_MODEL: z.string(),
  NEXT_PUBLIC_SUPABASE_URL: z.url({
    protocol: /^https?$/,
    error: "must be a full URL, such as https://abcdefgh.supabase.co",
  }),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z
    .string()
    .refine((key) => !isElevatedSupabaseKey(key), {
      error:
        "is a secret key and would be exposed in the browser; use the publishable key",
    }),
  SUPABASE_SERVICE_ROLE_KEY: z.string().refine(isElevatedSupabaseKey, {
    error: "is not a secret key; use the sb_secret_ (or legacy service_role) key",
  }),
  GMAIL_USER: z.email({ error: "must be a full email address" }),
  // Google displays app passwords in groups of four separated by spaces.
  GMAIL_APP_PASSWORD: z
    .string()
    .transform((value) => value.replace(/\s/g, ""))
    .refine((value) => value.length === 16, {
      error: "must be a 16-character Google app password",
    }),
  EMAIL_RECIPIENT_ALLOWLIST: z
    .string()
    .default("")
    .transform((value) =>
      value
        .split(",")
        .map((address) => address.trim().toLowerCase())
        .filter(Boolean),
    )
    .pipe(
      z.array(
        z.email({ error: "must be a comma-separated list of email addresses" }),
      ),
    ),
});

export type Env = z.infer<typeof envSchema>;
export type EnvName = keyof Env;

const ALL_NAMES = Object.keys(envSchema.shape) as EnvName[];

export class EnvError extends Error {
  constructor(
    readonly missing: string[],
    readonly invalid: string[],
  ) {
    const lines = ["Environment is not configured correctly."];
    if (missing.length) lines.push(`Missing: ${missing.join(", ")}`);
    if (invalid.length) lines.push(`Invalid: ${invalid.join("; ")}`);
    lines.push(
      "Set these in .env.local (local) or in the Vercel project settings (deployed). See .env.example.",
    );
    super(lines.join("\n"));
    this.name = "EnvError";
  }
}

/**
 * Validates the named variables, or all of them, and reports every problem at
 * once. Messages contain variable names only, never values.
 */
export function parseEnv<Name extends EnvName = EnvName>(
  source: EnvSource,
  names: readonly Name[] = ALL_NAMES as Name[],
): Pick<Env, Name> {
  const values: Record<string, unknown> = {};
  const missing: string[] = [];
  const invalid: string[] = [];

  for (const name of names) {
    // `NAME=` in an env file gives an empty string, which counts as not set.
    const raw = source[name]?.trim() || undefined;
    const field = envSchema.shape[name];

    if (raw === undefined && !field.safeParse(undefined).success) {
      missing.push(name);
      continue;
    }
    const result = field.safeParse(raw);
    if (result.success) {
      values[name] = result.data;
    } else {
      invalid.push(`${name} ${result.error.issues[0].message}`);
    }
  }

  if (missing.length || invalid.length) throw new EnvError(missing, invalid);
  return values as Pick<Env, Name>;
}
