"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type SignOutState = { error?: string };

export async function signOut(): Promise<SignOutState> {
  const failed = { error: "Sign-out failed. You are still signed in." };
  try {
    const supabase = await createClient();
    // This device only: signing out elsewhere is not what the button says.
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) {
      console.error("Sign-out failed", error.status, error.code);
      return failed;
    }
  } catch (error) {
    console.error("Sign-out failed", error instanceof Error ? error.name : "");
    return failed;
  }
  redirect("/login");
}
