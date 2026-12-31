import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { IntakeForm } from "@/components/proposal/intake-form";
import { ProposalPreview } from "@/components/proposal/proposal-preview";
import { SourceCard } from "@/components/proposal/source-card";
import { requireUser } from "@/lib/auth";
import { toInput } from "@/lib/intake";
import { getProposal, getSource } from "@/lib/proposals";
import { ListSkeleton } from "@/components/ui/state";

export const metadata: Metadata = { title: "Proposal · Koya Talent" };

// Proposal data is user-specific and loaded at request time, so navigation to
// this route is allowed to wait for the server render.
export const instant = false;

// Generation runs as a server action of this page and can take a few minutes.
export const maxDuration = 300;

// The proposal is per user and read at request time, so it sits behind a
// Suspense boundary and the page shell can be prerendered.
async function ProposalContent({ id }: { id: string }) {
  const user = await requireUser();
  const proposal = await getProposal(id);
  if (!proposal) notFound();
  const source = await getSource(proposal.id);

  return (
    <IntakeForm
      // A different proposal must not inherit this one's typed values.
      key={proposal.id}
      id={proposal.id}
      version={proposal.version}
      status={proposal.status}
      values={toInput(proposal)}
      isAdmin={user.role === "admin"}
      hasContent={proposal.content !== null}
      // Version 1 has never been saved, so its suggestions are unreviewed.
      suggestions={
        source && proposal.version === 1 ? source.suggestions : undefined
      }
    >
      {source && <SourceCard source={source} />}
      <ProposalPreview proposal={proposal} />
    </IntakeForm>
  );
}

export default function ProposalPage({
  params,
}: PageProps<"/proposals/[id]">) {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <ProposalRoute params={params} />
    </Suspense>
  );
}

async function ProposalRoute({ params }: { params: Promise<{ id: string }> }) {
  return <ProposalContent id={(await params).id} />;
}
