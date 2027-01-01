"use client";

import { useEffect } from "react";
import { StateCard } from "@/components/state-card";
import { Button } from "@/components/ui/button";

export function ErrorState({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  // Matches the server log entry in production, where the message is hidden.
  const digest =
    error instanceof Error ? (error as { digest?: string }).digest : undefined;

  return (
    <StateCard
      alert
      title="This page could not be loaded"
      action={<Button onClick={retry}>Try again</Button>}
    >
      Something went wrong. Nothing was changed.
      {digest ? ` Reference: ${digest}` : ""}
    </StateCard>
  );
}
