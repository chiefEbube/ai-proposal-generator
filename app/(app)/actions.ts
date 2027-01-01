"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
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

const themeSchema = z.enum(["light", "dark"]);
const THEME_FAILED = "The theme was not saved. Please try again.";

export async function saveTheme(theme: string): Promise<{ error?: string }> {
  // Outside the try: it redirects by throwing.
  const user = await requireUser();
  const parsed = themeSchema.safeParse(theme);
  if (!parsed.success) return { error: THEME_FAILED };

  try {
    // As the user, so row level security limits the write to their own row.
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("profiles")
      .update({ theme: parsed.data })
      .eq("id", user.id)
      .select("theme")
      .maybeSingle();
    // No row means nothing was written, even without an error.
    if (error || !data) {
      console.error("Saving the theme failed", error?.code ?? "no row updated");
      return { error: THEME_FAILED };
    }
  } catch (error) {
    console.error("Saving the theme failed", error instanceof Error ? error.name : "");
    return { error: THEME_FAILED };
  }
  revalidatePath("/", "layout");
  return {};
}
