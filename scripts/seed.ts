// Creates one admin and one salesperson. Safe to run again: existing accounts
// keep their password, and their name and role are set from the variables.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { parseEnv } from "../lib/env-schema";
import { runCheck } from "./run-check";

const account = z.object({
  email: z.email({ error: "must be a full email address" }),
  password: z.string().min(12, { error: "must be at least 12 characters" }),
  name: z.string().trim().min(1),
});

function readAccount(prefix: "SEED_ADMIN" | "SEED_SALESPERSON") {
  const result = account.safeParse({
    email: process.env[`${prefix}_EMAIL`]?.trim().toLowerCase(),
    password: process.env[`${prefix}_PASSWORD`],
    name: process.env[`${prefix}_NAME`],
  });
  if (result.success) return result.data;
  // Name the variables, never their values.
  const problems = result.error.issues.map((issue) => {
    const name = `${prefix}_${String(issue.path[0]).toUpperCase()}`;
    return process.env[name] ? `${name} ${issue.message}` : `${name} is missing`;
  });
  throw new Error(`Set these in .env.local: ${problems.join("; ")}`);
}

async function findUserId(client: SupabaseClient, email: string) {
  const perPage = 1000;
  for (let page = 1; ; page++) {
    const { data, error } = await client.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(`Listing users failed: ${error.message}`);
    const user = data.users.find((u) => u.email?.toLowerCase() === email);
    if (user) return user.id;
    if (data.users.length < perPage) return undefined;
  }
}

runCheck("Seed users", async () => {
  const env = parseEnv(process.env, [
    "NEXT_PUBLIC_SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
  ]);
  // Read both before creating either.
  const accounts = [
    { role: "admin", ...readAccount("SEED_ADMIN") },
    { role: "salesperson", ...readAccount("SEED_SALESPERSON") },
  ];
  if (accounts[0].email === accounts[1].email) {
    throw new Error("The admin and salesperson need different email addresses.");
  }

  const client = createClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  for (const { role, email, password, name } of accounts) {
    let id = await findUserId(client, email);
    const existed = id !== undefined;
    if (!id) {
      const { data, error } = await client.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      if (error) throw new Error(`Creating the ${role} failed: ${error.message}`);
      id = data.user.id;
    }

    const { error } = await client
      .from("profiles")
      .upsert({ id, full_name: name, role });
    if (error) throw new Error(`Saving the ${role} profile failed: ${error.message}`);
    console.log(
      existed
        ? `${role}: account already existed (password unchanged), profile saved.`
        : `${role}: account created, profile saved.`,
    );
  }
});
