// The facts printed at the top of the PDF, all taken from the stored proposal.
import { longDate, or } from "@/lib/proposal/template";
import type { Proposal } from "@/lib/proposals";

/** How long the quoted price stands, counted from the date of issue. */
export const VALID_DAYS = 30;

export type ProposalDetails = {
  client: string;
  company: string;
  preparedBy: string;
  callDate: string;
  reference: string;
  issued: string;
  validUntil: string;
};

/**
 * Issued on the day of approval, so a retry prints the same dates. A preview,
 * and the PDF made while approving, are dated `now`.
 */
export function proposalDetails(
  proposal: Proposal,
  now = new Date(),
): ProposalDetails {
  const issued = proposal.approved_at ? new Date(proposal.approved_at) : now;
  const expires = new Date(issued);
  expires.setUTCDate(expires.getUTCDate() + VALID_DAYS);
  const day = (date: Date) => longDate(date.toISOString().slice(0, 10));
  const code = proposal.id.slice(0, 6).toUpperCase();

  return {
    client: or(proposal.client_name),
    company: or(proposal.company_name),
    preparedBy: or(proposal.salesperson_name),
    callDate: longDate(proposal.date_of_call),
    reference: `KT-${issued.getUTCFullYear()}-${code} v${proposal.version}`,
    issued: day(issued),
    validUntil: day(expires),
  };
}
