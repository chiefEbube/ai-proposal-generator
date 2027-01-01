import type { Metadata } from "next";
import { Suspense } from "react";
import { ProposalList } from "@/components/proposal-list";
import { PageHeader } from "@/components/page-header";
import { ProposalListSkeleton } from "@/components/skeletons";
import { StateCard } from "@/components/state-card";
import { requireAdmin } from "@/lib/auth";
import { LIST_LIMIT, listPendingApprovals } from "@/lib/proposals";

export const metadata: Metadata = { title: "Approvals · Koya Talent" };

export default function ApprovalsPage() {
  return (
    <>
      <PageHeader title="Approvals" />
      <Suspense fallback={<ProposalListSkeleton />}>
        <ApprovalsContent />
      </Suspense>
    </>
  );
}

async function ApprovalsContent() {
  await requireAdmin();
  const proposals = await listPendingApprovals();

  return (
    <>
      {proposals.length > 0 ? (
        <ProposalList proposals={proposals} showOwner />
      ) : (
        <StateCard title="Nothing to review">
          Proposals submitted for approval appear here.
        </StateCard>
      )}
      {proposals.length === LIST_LIMIT && (
        <p className="text-muted-foreground">
          Showing the {LIST_LIMIT} that have waited longest.
        </p>
      )}
    </>
  );
}
