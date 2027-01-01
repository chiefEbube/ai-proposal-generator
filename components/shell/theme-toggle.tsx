"use client";

import { useTheme } from "next-themes";
import { useId, useState, useSyncExternalStore, useTransition } from "react";
import { saveTheme } from "@/app/(app)/actions";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

const never = () => () => {};

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const id = useId();
  const [failure, setFailure] = useState<string>();
  const [pending, startTransition] = useTransition();
  // The server does not know the theme, so the first render must not use it.
  const hydrated = useSyncExternalStore(never, () => true, () => false);

  function change(dark: boolean) {
    const previous = dark ? "light" : "dark";
    const next = dark ? "dark" : "light";
    setFailure(undefined);
    setTheme(next);
    startTransition(async () => {
      let result;
      try {
        result = await saveTheme(next);
      } catch {
        result = {
          error: "Could not reach the server, so the theme was not saved.",
        };
      }
      if (result.error) {
        setTheme(previous);
        setFailure(result.error);
      }
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex min-h-10 items-center justify-between gap-3">
        <Label htmlFor={id}>Dark mode</Label>
        <Switch
          id={id}
          checked={hydrated && resolvedTheme === "dark"}
          disabled={!hydrated || pending}
          onCheckedChange={change}
        />
      </div>
      {failure && (
        <p role="alert" className="text-destructive">
          {failure}
        </p>
      )}
    </div>
  );
}
