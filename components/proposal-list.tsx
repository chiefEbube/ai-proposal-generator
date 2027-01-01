import Link from "next/link";
import { StatusBadge } from "@/components/status-badge";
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
    <Card className="py-0">
      <ul className="divide-y">
        {proposals.map((proposal) => {
          const status = proposalStatuses[proposal.status];
          return (
            <li key={proposal.id}>
              <Link
                href={`/proposals/${proposal.id}`}
                // Inset, so the card does not clip the focus outline.
                className="flex flex-col gap-2 p-4 -outline-offset-2 hover:bg-accent md:flex-row md:items-center md:gap-4"
              >
                <div className="min-w-0 flex-1 wrap-anywhere">
                  <p className="font-medium">
                    {proposal.company_name || "No company yet"}
                  </p>
                  <p className="text-muted-foreground">
                    {proposal.client_name || "No client name yet"}
                  </p>
                </div>
                {showOwner && (
                  <p className="text-muted-foreground wrap-anywhere md:w-40">
                    By {proposal.owner?.full_name ?? "Unknown"}
                  </p>
                )}
                <div className="flex items-center justify-between gap-4 md:w-80">
                  <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
                  <p className="text-muted-foreground">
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
