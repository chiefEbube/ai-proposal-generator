"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export function NewProposalAction() {
  const router = useRouter();

  return (
    <Button
      type="button"
      onClick={() => router.push(`/proposals/new?flow=${window.crypto.randomUUID()}`)}
    >
      New proposal
    </Button>
  );
}
