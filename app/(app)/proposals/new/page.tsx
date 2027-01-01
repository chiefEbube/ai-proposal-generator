import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { NewProposal } from "@/components/proposal/notes-step";
import { requireUser } from "@/lib/auth";
import { toInput } from "@/lib/intake";
import { NewProposalSkeleton } from "@/components/skeletons";

export const metadata: Metadata = { title: "New proposal · Koya Talent" };

// Reading notes runs as a server action of this page and calls Claude.
export const maxDuration = 300;

export default function NewProposalPage() {
  return (
    <Suspense fallback={<NewProposalSkeleton />}>
      <NewProposalContent />
    </Suspense>
  );
}

async function NewProposalContent() {
  const user = await requireUser();
  if (user.role === "admin") redirect("/approvals");
  return (
    <NewProposal
      userId={user.id}
      values={toInput({ salesperson_name: user.fullName })}
      isAdmin={user.role === "admin"}
    />
  );
}
