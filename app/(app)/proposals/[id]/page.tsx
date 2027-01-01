import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { NewProposal } from "@/components/proposal/notes-step";
import { ProposalPreview } from "@/components/proposal/proposal-preview";
import { ProposalWorkspace } from "@/components/proposal/proposal-workspace";
import { SourceCard } from "@/components/proposal/source-card";
import { requireUser } from "@/lib/auth";
import { toInput } from "@/lib/intake";
import { messageIdFor } from "@/lib/email/proposal-email";
import { contentSchema, gapsSchema } from "@/lib/proposal/content";
import { unquotedAmounts } from "@/lib/proposal/money";
import {
  allGaps,
  hasUnconfirmed,
  renderProposal,
} from "@/lib/proposal/template";
import {
  canResolveDelivery,
  getProposal,
  getReviewComment,
  getSource,
} from "@/lib/proposals";
import { Alert } from "@/components/ui/alert";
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
  const gaps = gapsSchema.safeParse(proposal.gaps);

  // Nothing readable to show yet: fill in the details and generate.
  if (!content.success || !gaps.success) {
    return (
      <NewProposal
        userId={user.id}
        isAdmin={user.role === "admin"}
        values={toInput(proposal)}
        initialDraft={{
          id: proposal.id,
          version: proposal.version,
          status: proposal.status,
          values: toInput(proposal),
          notesText: source?.text ?? "",
          suggestions: source?.suggestions ?? undefined,
          hasSource: source !== null && source.suggestions !== null,
        }}
      >
        {proposal.content !== null && (
          <Alert variant="destructive">
            The generated proposal could not be read. Generate it again.
          </Alert>
        )}
        <Link href={`/log/${proposal.id}`} className="self-start text-primary underline">
          View history
        </Link>
      </NewProposal>
    );
  }

  const document = renderProposal(proposal, content.data);
  return (
    <ProposalWorkspace
      key={proposal.id}
      id={proposal.id}
      version={proposal.version}
      values={toInput(proposal)}
      content={content.data}
      gaps={allGaps(proposal, gaps.data)}
      unquoted={unquotedAmounts(
        Object.values(content.data).flat(),
        proposal.estimated_pricing,
      )}
      review={{
        status: proposal.status,
        isAdmin: user.role === "admin",
        hasContent: true,
        clientEmail: proposal.client_email,
        unconfirmed: hasUnconfirmed(document),
        comment,
        lastError: proposal.last_error,
        sentAt: proposal.sent_at,
        messageId: messageIdFor(proposal.id, proposal.version),
        canResolve,
      }}
      preview={<ProposalPreview document={document} />}
      source={source && <SourceCard source={source} />}
    />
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
