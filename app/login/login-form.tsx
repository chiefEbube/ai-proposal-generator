"use client";

import { useActionState } from "react";
import { InputField } from "@/components/form-fields";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { signIn } from "./actions";
import type { LoginState } from "./schema";

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(
    signIn,
    {},
  );

  return (
    // noValidate: the server's messages appear beside the fields instead.
    <form action={action} noValidate className="flex flex-col gap-4">
      {state.formError && (
        <Alert variant="destructive">{state.formError}</Alert>
      )}
      <InputField
        label="Email"
        name="email"
        type="email"
        autoComplete="username"
        defaultValue={state.email}
        error={state.fieldErrors?.email}
      />
      <InputField
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        error={state.fieldErrors?.password}
      />
      <Button type="submit" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
