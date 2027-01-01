import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ProposalList } from "@/components/proposal-list";
import { PageHeader } from "@/components/page-header";
import { ProposalListSkeleton } from "@/components/skeletons";
import { StateCard } from "@/components/state-card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requireUser } from "@/lib/auth";
import { LIST_LIMIT, listProposals } from "@/lib/proposals";
import { MAX_SEARCH_LENGTH, parseSearch } from "@/lib/search";

export const metadata: Metadata = { title: "Proposals · Koya Talent" };

export default async function ProposalsPage({
  searchParams,
}: PageProps<"/proposals">) {
  const user = await requireUser();
  if (user.role === "admin") redirect("/approvals");
  return (
    <>
      <PageHeader
        title="Proposals"
        action={
          <Link href="/proposals/new" className={buttonVariants()}>
            New proposal
          </Link>
        }
      />
      <Suspense fallback={<ProposalListSkeleton search />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Results({
  searchParams,
}: Pick<PageProps<"/proposals">, "searchParams">) {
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
        <Button type="submit" variant="outline">
          Search
        </Button>
      </Form>

      {proposals.length > 0 ? (
        <ProposalList proposals={proposals} />
      ) : search ? (
        <StateCard
          title="No matching proposals"
          action={
            <Link href="/proposals" className={buttonVariants({ variant: "outline" })}>
              Clear search
            </Link>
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
        <p className="text-muted-foreground">
          Showing the {LIST_LIMIT} most recently updated. Search to find others.
        </p>
      )}
    </>
  );
}
