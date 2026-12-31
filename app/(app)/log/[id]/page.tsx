import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LogList } from "@/components/log-list";
import { Badge } from "@/components/ui/badge";
import { ButtonLink, buttonClass } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { ListSkeleton, StateCard } from "@/components/ui/state";
import { requireUser } from "@/lib/auth";
import { LOG_MAX_ROWS, readWholeLog } from "@/lib/log/query";
import { proposalStatuses } from "@/lib/proposal-status";
import { getProposal } from "@/lib/proposals";

export const metadata: Metadata = { title: "History · Koya Talent" };

// User-specific and loaded at request time, as on the proposal page.
export const instant = false;

export default function HistoryPage({ params }: PageProps<"/log/[id]">) {
  return (
    <Suspense fallback={<ListSkeleton />}>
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
            <Badge tone={status.tone}>{status.label}</Badge>
            <ButtonLink href={`/proposals/${proposal.id}`} variant="secondary">
              Open proposal
            </ButtonLink>
            {entries && (
              <a
                href={`/log/export?proposal=${proposal.id}`}
                download
                className={buttonClass("secondary")}
              >
                Export CSV
              </a>
            )}
          </div>
        }
      />
      <p className="text-muted wrap-anywhere">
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
