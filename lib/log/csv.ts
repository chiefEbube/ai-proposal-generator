import {
  detailItems,
  errorText,
  eventLabel,
  logTime,
  roleLabel,
  type LogEntry,
} from "@/lib/log/entries";
import { proposalStatuses } from "@/lib/proposal-status";

// A spreadsheet may run a cell that starts with one of these as a formula,
// including the full-width forms (OWASP, "CSV injection").
const FORMULA = /^[=+\-@\t\r\n＝＋－＠]/;

export function csvCell(value: string): string {
  const safe = FORMULA.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

const header = [
  "Time (UTC)",
  "Proposal ID",
  "Company",
  "Client",
  "Event",
  "Outcome",
  "Status before",
  "Status after",
  "Actor",
  "Role",
  "Error detail",
  "Details",
];

const row = (entry: LogEntry) => [
  logTime(entry.createdAt),
  entry.proposalId,
  entry.company ?? "",
  entry.client ?? "",
  eventLabel(entry.event),
  entry.outcome,
  entry.from ? proposalStatuses[entry.from].label : "",
  entry.to ? proposalStatuses[entry.to].label : "",
  entry.actor,
  roleLabel(entry.role),
  errorText(entry),
  detailItems(entry.detail)
    .map(([label, value]) => `${label}: ${value}`)
    .join("; "),
];

/** With a byte order mark, so Excel reads ₦ and accented names correctly. */
export function logCsv(entries: LogEntry[]): string {
  const lines = [header, ...entries.map(row)].map((cells) =>
    cells.map(csvCell).join(","),
  );
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
