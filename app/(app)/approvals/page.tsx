import type { Metadata } from "next";
import { Suspense } from "react";
import { ListFilters } from "@/components/list-filters";
import { ListNavigationProvider, ListResults } from "@/components/list-navigation";
import { ListPagination } from "@/components/list-pagination";
import { ProposalList } from "@/components/proposal-list";
import { PageHeader } from "@/components/page-header";
import { ProposalListSkeleton } from "@/components/skeletons";
import { StateCard } from "@/components/state-card";
import { requireAdmin } from "@/lib/auth";
import { listPendingApprovals } from "@/lib/proposals";
import { parseListPage, parseProposalDateOrder } from "@/lib/proposal-status";

export const metadata: Metadata = { title: "Approvals · Koya Talent" };

export default function ApprovalsPage({ searchParams }: PageProps<"/approvals">) {
  return (
    <ListNavigationProvider>
      <PageHeader title="Approvals" />
      <Suspense fallback={<ProposalListSkeleton />}>
        <ApprovalsContent searchParams={searchParams} />
      </Suspense>
    </ListNavigationProvider>
  );
}

async function ApprovalsContent({
  searchParams,
}: Pick<PageProps<"/approvals">, "searchParams">) {
  await requireAdmin();
  const params = await searchParams;
  const sort = parseProposalDateOrder(params.sort, "oldest");
  const page = parseListPage(params.page);
  const { proposals, hasNextPage } = await listPendingApprovals({ sort, page });

  return (
    <>
      <ListFilters pathname="/approvals" sort={sort} />
      <ListResults label="Loading approvals…">
        {proposals.length > 0 ? (
          <ProposalList proposals={proposals} showOwner />
        ) : (
          <StateCard title={page > 1 ? "No proposals on this page" : "Nothing to review"}>
            {page > 1
              ? "Go to the previous page to see earlier approvals."
              : "Proposals submitted for approval appear here."}
          </StateCard>
        )}
      </ListResults>
      <ListPagination pathname="/approvals" page={page} hasNextPage={hasNextPage} params={{ sort }} />
    </>
  );
}
