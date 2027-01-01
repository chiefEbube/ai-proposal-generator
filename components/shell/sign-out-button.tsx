"use client";

import { useActionState } from "react";
import { signOut, type SignOutState } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";

export function SignOutButton() {
  const [state, action, pending] = useActionState<SignOutState>(signOut, {});
  return (
    <form action={action} className="flex flex-col gap-2">
      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? "Signing out…" : "Sign out"}
      </Button>
      {state.error && (
        <p role="alert" className="text-destructive">
          {state.error}
        </p>
      )}
    </form>
  );
}
