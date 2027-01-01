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

/** The statuses save_proposal accepts. Everything after them is read-only. */
export function isEditable(status: ProposalStatus) {
  return (
    status === "draft" ||
    status === "pending_approval" ||
    status === "changes_requested"
  );
}
