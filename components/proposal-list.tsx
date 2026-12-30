import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { proposalStatuses } from "@/lib/proposal-status";
import type { ProposalRow } from "@/lib/proposals";

const date = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeZone: "UTC",
});

/** Stacked rows on a phone, columns on a desktop. */
export function ProposalList({
  proposals,
  showOwner = false,
}: {
  proposals: ProposalRow[];
  showOwner?: boolean;
}) {
  return (
    <Card>
      <ul className="divide-y divide-line">
        {proposals.map((proposal) => {
          const status = proposalStatuses[proposal.status];
          return (
            <li key={proposal.id}>
              <Link
                href={`/proposals/${proposal.id}`}
                className="flex flex-col gap-2 p-4 hover:bg-accent-soft md:flex-row md:items-center md:gap-4"
              >
              <div className="min-w-0 flex-1 wrap-anywhere">
                <p className="font-medium">
                  {proposal.company_name || "No company yet"}
                </p>
                <p className="text-muted">
                  {proposal.client_name || "No client name yet"}
                </p>
              </div>
              {showOwner && (
                <p className="text-muted wrap-anywhere md:w-40">
                  By {proposal.owner?.full_name ?? "Unknown"}
                </p>
              )}
              <div className="flex items-center justify-between gap-4 md:w-80">
                <Badge tone={status.tone}>{status.label}</Badge>
                <p className="text-muted">
                  Updated {date.format(new Date(proposal.updated_at))}
                </p>
              </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
