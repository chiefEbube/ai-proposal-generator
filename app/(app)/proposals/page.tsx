import type { Metadata } from "next";
import Form from "next/form";
import { Suspense } from "react";
import { ProposalList } from "@/components/proposal-list";
import { Button, ButtonLink } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { ListSkeleton, StateCard } from "@/components/ui/state";
import { requireUser } from "@/lib/auth";
import { LIST_LIMIT, listProposals } from "@/lib/proposals";
import { MAX_SEARCH_LENGTH, parseSearch } from "@/lib/search";

export const metadata: Metadata = { title: "Proposals · Koya Talent" };

export default function ProposalsPage({
  searchParams,
}: PageProps<"/proposals">) {
  return (
    <>
      <PageHeader
        title="Proposals"
        action={<ButtonLink href="/proposals/new">New proposal</ButtonLink>}
      />
      <Suspense fallback={<ListSkeleton />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Results({
  searchParams,
}: Pick<PageProps<"/proposals">, "searchParams">) {
  await requireUser();
  const search = parseSearch((await searchParams).q);
  const proposals = await listProposals(search);

  return (
    <>
      <Form action="/proposals" role="search" className="flex gap-2">
        <Input
          // Remount when the URL changes, so the box matches the results.
          key={search}
          type="search"
          name="q"
          aria-label="Search by client or company"
          placeholder="Search client or company"
          defaultValue={search}
          maxLength={MAX_SEARCH_LENGTH}
          className="max-w-sm"
        />
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </Form>

      {proposals.length > 0 ? (
        <ProposalList proposals={proposals} />
      ) : search ? (
        <StateCard
          title="No matching proposals"
          action={
            <ButtonLink href="/proposals" variant="secondary">
              Clear search
            </ButtonLink>
          }
        >
          Nothing matches “{search}”.
        </StateCard>
      ) : (
        <StateCard title="No proposals yet">
          Use “New proposal” to start your first one.
        </StateCard>
      )}

      {proposals.length === LIST_LIMIT && (
        <p className="text-muted">
          Showing the {LIST_LIMIT} most recently updated. Search to find others.
        </p>
      )}
    </>
  );
}
