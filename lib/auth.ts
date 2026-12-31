import "server-only";
import { io } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type Role = "salesperson" | "admin";
export type CurrentUser = { id: string; fullName: string; role: Role };

type Session =
  | { state: "signed-out" }
  | { state: "no-profile" }
  | { state: "ok"; user: CurrentUser };

// Once per request. The role comes from the database, never from the token.
const readSession = cache(async (): Promise<Session> => {
  // getClaims() reads the clock to check the token's expiry. Marking the read
  // as request-time keeps the signed-in shell out of the prerendered HTML.
  await io();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims.sub;
  if (!id) return { state: "signed-out" };

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("full_name, role")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    throw new Error(`Reading the profile failed: ${error.code} ${error.message}`);
  }
  if (!profile) return { state: "no-profile" };

  return {
    state: "ok",
    user: { id, fullName: profile.full_name, role: profile.role as Role },
  };
});

export async function requireUser(): Promise<CurrentUser> {
  const session = await readSession();
  if (session.state === "signed-out") redirect("/login");
  if (session.state === "no-profile") redirect("/no-access");
  return session.user;
}

/** Others are told the page does not exist. */
export async function requireAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (user.role !== "admin") notFound();
  return user;
}
