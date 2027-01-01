"use client";

import { useTheme } from "next-themes";
import { useEffect, useEffectEvent } from "react";
import type { Theme } from "@/lib/theme";

/** Applies the theme saved on the profile, for example after signing in. */
export function ThemeSync({ theme }: { theme: Theme }) {
  const { setTheme } = useTheme();
  // Only a change of the saved value applies it, not a change made here.
  const apply = useEffectEvent((saved: Theme) => setTheme(saved));
  useEffect(() => apply(theme), [theme]);
  return null;
}
