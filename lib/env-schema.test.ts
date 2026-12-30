import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { EnvError, envSchema, parseEnv } from "@/lib/env-schema";

const legacyKey = (role: string) =>
  `header.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.signature`;

const valid = {
  ANTHROPIC_API_KEY: "test-anthropic-key",
  ANTHROPIC_MODEL: "claude-sonnet-5-6",
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_test",
  SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  GMAIL_USER: "sender@example.com",
  GMAIL_APP_PASSWORD: "abcd efgh ijkl mnop",
  EMAIL_RECIPIENT_ALLOWLIST: "",
};

function errorFrom(run: () => unknown): EnvError {
  try {
    run();
  } catch (error) {
    if (error instanceof EnvError) return error;
    throw error;
  }
  throw new Error("Expected an EnvError");
}

describe("parseEnv", () => {
  test("accepts a complete environment and normalises values", () => {
    const env = parseEnv({
      ...valid,
      EMAIL_RECIPIENT_ALLOWLIST: "One@example.com, two@example.com",
    });
    expect(env.GMAIL_APP_PASSWORD).toBe("abcdefghijklmnop");
    expect(env.EMAIL_RECIPIENT_ALLOWLIST).toEqual([
      "one@example.com",
      "two@example.com",
    ]);
  });

  test("names every missing required variable at once", () => {
    const required = Object.keys(valid).filter(
      (name) => name !== "EMAIL_RECIPIENT_ALLOWLIST",
    );
    const error = errorFrom(() => parseEnv({}));
    expect(error.missing).toEqual(required);
    for (const name of required) expect(error.message).toContain(name);
  });

  test("treats blank values as missing", () => {
    const error = errorFrom(() => parseEnv({ ...valid, GMAIL_USER: "  " }));
    expect(error.missing).toEqual(["GMAIL_USER"]);
  });

  test("allowlist is optional", () => {
    const env = parseEnv({ ...valid, EMAIL_RECIPIENT_ALLOWLIST: undefined });
    expect(env.EMAIL_RECIPIENT_ALLOWLIST).toEqual([]);
  });

  test.each([
    ["NEXT_PUBLIC_SUPABASE_URL", "not-a-url"],
    ["GMAIL_USER", "not-an-email"],
    ["GMAIL_APP_PASSWORD", "wrong-length-secret"],
    ["EMAIL_RECIPIENT_ALLOWLIST", "ok@example.com, broken"],
  ])("reports an invalid %s without printing its value", (name, value) => {
    const error = errorFrom(() => parseEnv({ ...valid, [name]: value }));
    expect(error.missing).toEqual([]);
    expect(error.message).toContain(name);
    expect(error.message).not.toContain(value);
  });

  test.each(["sb_secret_test", legacyKey("service_role")])(
    "refuses a secret Supabase key in the public variable",
    (key) => {
      const error = errorFrom(() =>
        parseEnv({ ...valid, NEXT_PUBLIC_SUPABASE_ANON_KEY: key }),
      );
      expect(error.message).toContain("NEXT_PUBLIC_SUPABASE_ANON_KEY");
    },
  );

  test("accepts legacy Supabase keys in the right places", () => {
    expect(() =>
      parseEnv({
        ...valid,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: legacyKey("anon"),
        SUPABASE_SERVICE_ROLE_KEY: legacyKey("service_role"),
      }),
    ).not.toThrow();
  });

  test("can validate a subset", () => {
    const names = ["GMAIL_USER"] as const;
    expect(parseEnv({ GMAIL_USER: valid.GMAIL_USER }, names)).toEqual({
      GMAIL_USER: valid.GMAIL_USER,
    });
  });
});

test(".env.example lists exactly the variables the app validates", () => {
  const listed = [
    ...readFileSync(".env.example", "utf8").matchAll(/^([A-Z_]+)=/gm),
  ].map((match) => match[1]);
  expect(listed.sort()).toEqual(Object.keys(envSchema.shape).sort());
});
