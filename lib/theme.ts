import "server-only";
import { createClient } from "@/lib/supabase/server";

export type Theme = "light" | "dark";

/**
 * The user's saved theme. A failure is logged and gives light: a colour
 * preference must not stop anyone using the app.
 */
export async function getTheme(userId: string): Promise<Theme> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("theme")
    .eq("id", userId)
    .maybeSingle();
  if (error) console.error("Reading the theme failed", error.code);
  return data?.theme === "dark" ? "dark" : "light";
}
