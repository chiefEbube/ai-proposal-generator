import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ClearListFilters, ListFilters, ListSearch } from "@/components/list-filters";
import { ListNavigationProvider, ListResults } from "@/components/list-navigation";
import { ListPagination } from "@/components/list-pagination";
import { NewProposalAction } from "@/components/new-proposal-action";
import { ProposalList } from "@/components/proposal-list";
import { PageHeader } from "@/components/page-header";
import { ProposalListSkeleton } from "@/components/skeletons";
import { StateCard } from "@/components/state-card";
import { requireUser } from "@/lib/auth";
import { listProposals } from "@/lib/proposals";
import { parseSearch } from "@/lib/search";
import {
  parseListPage,
  parseProposalDateOrder,
  parseProposalStatus,
} from "@/lib/proposal-status";

export const metadata: Metadata = { title: "Proposals · Koya Talent" };

export default function ProposalsPage({
  searchParams,
}: PageProps<"/proposals">) {
  return (
    <Suspense fallback={<ProposalListSkeleton search />}>
      <ProposalsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function ProposalsContent({
  searchParams,
}: Pick<PageProps<"/proposals">, "searchParams">) {
  const user = await requireUser();
  if (user.role === "admin") redirect("/approvals");
  const params = await searchParams;
  const search = parseSearch(params.q);
  const status = parseProposalStatus(params.status);
  const sort = parseProposalDateOrder(params.sort);
  const page = parseListPage(params.page);
  const { proposals, hasNextPage } = await listProposals({ search, status, sort, page });

  return (
    <ListNavigationProvider>
      <PageHeader
        title="Proposals"
        action={<NewProposalAction />}
      />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <ListSearch key={search} status={status} sort={sort} search={search} />
        <ListFilters pathname="/proposals" status={status} sort={sort} search={search} />
      </div>

      <ListResults label="Loading proposals…">
        {proposals.length > 0 ? (
          <ProposalList proposals={proposals} />
        ) : page > 1 ? (
          <StateCard title="No proposals on this page">
            Go to the previous page to see earlier results.
          </StateCard>
        ) : search || status ? (
          <StateCard
            title="No matching proposals"
            action={<ClearListFilters />}
          >
            {search ? `Nothing matches “${search}”.` : "No proposals match this status."}
          </StateCard>
        ) : (
          <StateCard title="No proposals yet">
            Use “New proposal” to start your first one.
          </StateCard>
        )}
      </ListResults>

      <ListPagination
        pathname="/proposals"
        page={page}
        hasNextPage={hasNextPage}
        params={{ q: search || undefined, status, sort }}
      />
    </ListNavigationProvider>
  );
}
