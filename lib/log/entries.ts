import { proposalStatuses, type ProposalStatus } from "@/lib/proposal-status";

/** Every event the functions and server actions write. */
export const logEvents = {
  created: "Created",
  notes_added: "Notes added",
  edited: "Edited",
  generated: "Generated",
  regenerated: "Section regenerated",
  submitted: "Submitted",
  changes_requested: "Changes requested",
  approved: "Approved",
  pdf_failed: "PDF failed",
  pdf_retry: "PDF retried",
  sending: "Sending started",
  send_not_started: "Sending not started",
  sent: "Sent",
  email_failed: "Email failed",
  email_retry: "Email retried",
  delivery_unknown: "Delivery unknown",
  sent_not_recorded: "Sent but not recorded",
  save_refused: "Save refused",
  edit_refused: "Edit refused",
  generate_refused: "Generation refused",
  generate_failed: "Generation failed",
  regenerate_refused: "Regeneration refused",
  regenerate_failed: "Regeneration failed",
  extract_failed: "Pre-fill failed",
  submit_refused: "Submission refused",
  request_changes_refused: "Change request refused",
  approve_refused: "Approval refused",
  retry_refused: "Retry refused",
  resolve_refused: "Delivery check refused",
} as const;

export type LogEvent = keyof typeof logEvents;

export type LogEntry = {
  id: number;
  proposalId: string;
  createdAt: string;
  company: string | null;
  client: string | null;
  event: string;
  outcome: "success" | "failure";
  actor: string;
  role: "salesperson" | "admin" | null;
  from: ProposalStatus | null;
  to: ProposalStatus | null;
  detail: unknown;
};

/** An event this list does not know is shown as it was stored. */
export const eventLabel = (event: string) =>
  Object.hasOwn(logEvents, event) ? logEvents[event as LogEvent] : event;

export const roleLabel = (role: LogEntry["role"]) =>
  role === "admin" ? "Admin" : role === "salesperson" ? "Salesperson" : "";

/** The status after the event, with the one before it when it changed. */
export function statusText({ from, to }: Pick<LogEntry, "from" | "to">) {
  const label = (status: ProposalStatus) => proposalStatuses[status].label;
  if (!to) return "";
  return from && from !== to ? `${label(from)} → ${label(to)}` : label(to);
}

/** UTC, as `2026-12-31 09:05:00`. */
export const logTime = (value: string) =>
  new Date(value).toISOString().slice(0, 19).replace("T", " ");

function read(detail: unknown) {
  const values =
    detail && typeof detail === "object"
      ? (detail as Record<string, unknown>)
      : {};
  return (key: string) => {
    const value = values[key];
    if (Array.isArray(value)) return value.join(", ");
    if (value === true) return "yes";
    return typeof value === "string" || typeof value === "number"
      ? String(value)
      : "";
  };
}

/** What went wrong. Empty for a success. */
export function errorText({ outcome, detail }: Pick<LogEntry, "outcome" | "detail">) {
  if (outcome !== "failure") return "";
  const get = read(detail);
  const message = get("error") || get("message");
  const code = get("code");
  if (!message) return code;
  return code ? `${message} (${code})` : message;
}

const detailLabels = [
  ["comment", "Comment"],
  ["version", "Version"],
  ["section", "Section"],
  ["kind", "Notes"],
  ["file_name", "File"],
  ["accepted_unconfirmed", "Sent with [To be confirmed]"],
  ["unquoted_amounts", "Amounts not in the pricing"],
  ["resolved_by_admin", "Settled by an admin"],
  ["model", "Model"],
  ["request_id", "Request ID"],
  ["email_message_id", "Message ID"],
  ["message_id", "Message ID"],
] as const;

/** Everything else worth reading about an event, as `[label, value]`. */
export function detailItems(detail: unknown): [string, string][] {
  const get = read(detail);
  return detailLabels.flatMap(([key, label]): [string, string][] => {
    const value = get(key);
    return value ? [[label, value]] : [];
  });
}
