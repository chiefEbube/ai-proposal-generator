import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { NewProposal } from "@/components/proposal/notes-step";
import { requireUser } from "@/lib/auth";
import { toInput } from "@/lib/intake";
import { NewProposalSkeleton } from "@/components/skeletons";

export const metadata: Metadata = { title: "New proposal · Koya Talent" };

// Reading notes runs as a server action of this page and calls Claude.
export const maxDuration = 300;

export default function NewProposalPage({ searchParams }: PageProps<"/proposals/new">) {
  return (
    <Suspense fallback={<NewProposalSkeleton />}>
      <NewProposalContent searchParams={searchParams} />
    </Suspense>
  );
}

async function NewProposalContent({
  searchParams,
}: Pick<PageProps<"/proposals/new">, "searchParams">) {
  const user = await requireUser();
  if (user.role === "admin") redirect("/approvals");
  const rawFlow = (await searchParams).flow;
  const wizardKey = typeof rawFlow === "string" && /^[0-9a-f-]{36}$/i.test(rawFlow)
    ? rawFlow
    : randomUUID();
  if (wizardKey !== rawFlow) redirect(`/proposals/new?flow=${wizardKey}`);
  return (
    <NewProposal
      userId={user.id}
      wizardKey={wizardKey}
      values={toInput({ salesperson_name: user.fullName })}
      isAdmin={user.role === "admin"}
    />
  );
}
