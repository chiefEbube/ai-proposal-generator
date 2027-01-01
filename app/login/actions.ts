"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { loginSchema, type LoginState } from "./schema";

const UNAVAILABLE =
  "Sign-in is not working right now. Please try again shortly.";

export async function signIn(
  _previous: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const submitted = String(formData.get("email") ?? "");
  const parsed = loginSchema.safeParse({
    email: submitted,
    password: formData.get("password") ?? "",
  });
  if (!parsed.success) {
    const fieldErrors: NonNullable<LoginState["fieldErrors"]> = {};
    for (const issue of parsed.error.issues) {
      fieldErrors[issue.path[0] as "email" | "password"] ??= issue.message;
    }
    return { email: submitted, fieldErrors };
  }

  const fail = (formError: string): LoginState => ({
    email: submitted,
    formError,
  });
  let destination: "/proposals" | "/approvals" = "/proposals";

  // Log codes only: never the email address or password.
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
    if (error) {
      if (error.code === "invalid_credentials") {
        return fail("Email or password is incorrect.");
      }
      console.error("Sign-in failed", error.status, error.code);
      return fail(UNAVAILABLE);
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("id, role")
      .eq("id", data.user.id)
      .maybeSingle();
    if (profileError || !profile) {
      if (profileError) {
        console.error("Sign-in profile read failed", profileError.code);
      }
      await supabase.auth.signOut({ scope: "local" });
      return fail(
        profileError
          ? UNAVAILABLE
          : "This account has not been given access. Ask an admin.",
      );
    }
    destination = profile.role === "admin" ? "/approvals" : "/proposals";
  } catch (error) {
    console.error("Sign-in failed", error instanceof Error ? error.name : "");
    return fail(UNAVAILABLE);
  }

  redirect(destination);
}
