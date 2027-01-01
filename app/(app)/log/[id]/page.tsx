import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LogList } from "@/components/log-list";
import { PageHeader } from "@/components/page-header";
import { HistorySkeleton } from "@/components/skeletons";
import { StateCard } from "@/components/state-card";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { LOG_MAX_ROWS, readWholeLog } from "@/lib/log/query";
import { proposalStatuses } from "@/lib/proposal-status";
import { getProposal } from "@/lib/proposals";

export const metadata: Metadata = { title: "History · Koya Talent" };

// User-specific and loaded at request time, as on the proposal page.
export const instant = false;

export default function HistoryPage({ params }: PageProps<"/log/[id]">) {
  return (
    <Suspense fallback={<HistorySkeleton />}>
      <History params={params} />
    </Suspense>
  );
}

async function History({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireUser();
  // Null for someone else's proposal, as for one that does not exist.
  const proposal = await getProposal(id);
  if (!proposal) notFound();
  const entries = await readWholeLog({ proposal: proposal.id }, { ascending: true });
  const status = proposalStatuses[proposal.status];

  return (
    <>
      <PageHeader
        title={`History: ${proposal.company_name || "No company yet"}`}
        action={
          <div className="flex flex-wrap items-center gap-3">
            <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
            <Link
              href={`/proposals/${proposal.id}`}
              className={buttonVariants({ variant: "outline" })}
            >
              Open proposal
            </Link>
            {entries && (
              <a
                href={`/log/export?proposal=${proposal.id}`}
                download
                className={buttonVariants({ variant: "outline" })}
              >
                Export CSV
              </a>
            )}
          </div>
        }
      />
      <p className="text-muted-foreground wrap-anywhere">
        Client: {proposal.client_name || "No client name yet"}. Oldest first.
      </p>
      {entries ? (
        <LogList entries={entries} timeline />
      ) : (
        <StateCard alert title="Too long to show">
          This proposal has more than {LOG_MAX_ROWS} log entries. Use the log
          page and filter by date.
        </StateCard>
      )}
    </>
  );
}
