import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { IntakeForm } from "@/components/proposal/intake-form";
import { ProposalPreview } from "@/components/proposal/proposal-preview";
import { ReviewPanel } from "@/components/proposal/review-panel";
import { SourceCard } from "@/components/proposal/source-card";
import { requireUser } from "@/lib/auth";
import { toInput } from "@/lib/intake";
import { messageIdFor } from "@/lib/email/proposal-email";
import { contentSchema } from "@/lib/proposal/content";
import { hasUnconfirmed, renderProposal } from "@/lib/proposal/template";
import {
  canResolveDelivery,
  getProposal,
  getReviewComment,
  getSource,
} from "@/lib/proposals";
import { ProposalFormSkeleton } from "@/components/skeletons";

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
  const comment = await getReviewComment(proposal.id);
  const canResolve = await canResolveDelivery(proposal);
  const content = contentSchema.safeParse(proposal.content);

  return (
    <IntakeForm
      // A different proposal must not inherit this one's typed values.
      key={proposal.id}
      id={proposal.id}
      version={proposal.version}
      review={
        <ReviewPanel
          status={proposal.status}
          isAdmin={user.role === "admin"}
          hasContent={content.success}
          clientEmail={proposal.client_email}
          unconfirmed={
            content.success &&
            hasUnconfirmed(renderProposal(proposal, content.data))
          }
          comment={comment}
          lastError={proposal.last_error}
          sentAt={proposal.sent_at}
          messageId={messageIdFor(proposal.id, proposal.version)}
          canResolve={canResolve}
        />
      }
      status={proposal.status}
      values={toInput(proposal)}
      isAdmin={user.role === "admin"}
      hasContent={proposal.content !== null}
      // Version 1 has never been saved, so its suggestions are unreviewed.
      suggestions={
        source && proposal.version === 1 ? source.suggestions : undefined
      }
    >
      <Link href={`/log/${proposal.id}`} className="self-start text-primary underline">
        View history
      </Link>
      {source && <SourceCard source={source} />}
      <ProposalPreview proposal={proposal} />
    </IntakeForm>
  );
}

export default function ProposalPage({
  params,
}: PageProps<"/proposals/[id]">) {
  return (
    <Suspense fallback={<ProposalFormSkeleton />}>
      <ProposalRoute params={params} />
    </Suspense>
  );
}

async function ProposalRoute({ params }: { params: Promise<{ id: string }> }) {
  return <ProposalContent id={(await params).id} />;
}
