import type { BadgeTone } from "@/components/status-badge";

export const proposalStatuses = {
  draft: { label: "Draft", tone: "neutral" },
  pending_approval: { label: "Pending approval", tone: "accent" },
  changes_requested: { label: "Changes requested", tone: "accent" },
  approved: { label: "Approved", tone: "accent" },
  pdf_failed: { label: "PDF failed", tone: "danger" },
  sending: { label: "Sending", tone: "accent" },
  email_failed: { label: "Email failed", tone: "danger" },
  sent: { label: "Sent", tone: "solid" },
} as const satisfies Record<string, { label: string; tone: BadgeTone }>;

export type ProposalStatus = keyof typeof proposalStatuses;
export type ProposalDateOrder = "newest" | "oldest";
export const proposalListFilterStatuses = [
  "draft",
  "pending_approval",
  "sent",
] as const satisfies readonly ProposalStatus[];

export function parseProposalStatus(
  value: string | string[] | undefined,
): (typeof proposalListFilterStatuses)[number] | undefined {
  const candidate = Array.isArray(value) ? value[0] : value;
  return candidate && proposalListFilterStatuses.includes(candidate as (typeof proposalListFilterStatuses)[number])
    ? candidate as (typeof proposalListFilterStatuses)[number]
    : undefined;
}

export function parseProposalDateOrder(
  value: string | string[] | undefined,
  fallback: ProposalDateOrder = "newest",
): ProposalDateOrder {
  const candidate = Array.isArray(value) ? value[0] : value;
  return candidate === "newest" || candidate === "oldest" ? candidate : fallback;
}

export function parseListPage(value: string | string[] | undefined): number {
  const candidate = Array.isArray(value) ? value[0] : value;
  const page = candidate ? Number(candidate) : 1;
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

/** The statuses save_proposal accepts. Everything after them is read-only. */
export function isEditable(status: ProposalStatus) {
  return (
    status === "draft" ||
    status === "pending_approval" ||
    status === "changes_requested"
  );
}
