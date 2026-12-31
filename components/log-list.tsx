import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  detailItems,
  errorText,
  eventLabel,
  logTime,
  roleLabel,
  statusText,
  type LogEntry,
} from "@/lib/log/entries";

const cell = "block wrap-anywhere md:table-cell md:p-3 md:align-top";
const headings = "p-3 text-left font-medium text-muted";

/**
 * Stacked rows on a phone, a table on a desktop. A timeline covers one
 * proposal, so it leaves that column out and shows the full detail instead.
 */
export function LogList({
  entries,
  timeline = false,
}: {
  entries: LogEntry[];
  timeline?: boolean;
}) {
  return (
    <Card>
      <table className="block w-full md:table">
        <thead className="hidden border-b border-line md:table-header-group">
          <tr>
            <th scope="col" className={headings}>Time (UTC)</th>
            {!timeline && <th scope="col" className={headings}>Proposal and client</th>}
            <th scope="col" className={headings}>Event and status</th>
            <th scope="col" className={headings}>Actor and role</th>
            <th scope="col" className={headings}>
              {timeline ? "Details" : "Error detail"}
            </th>
          </tr>
        </thead>
        <tbody className="block divide-y divide-line md:table-row-group">
          {entries.map((entry) => {
            const error = errorText(entry);
            return (
              <tr key={entry.id} className="flex flex-col gap-1 p-4 md:table-row">
                <td className={`${cell} text-muted md:w-32`}>
                  {logTime(entry.createdAt)}
                  <span className="md:hidden"> UTC</span>
                </td>
                {!timeline && (
                  <td className={cell}>
                    <Link
                      href={`/log/${entry.proposalId}`}
                      className="font-medium text-accent underline"
                    >
                      {entry.company || "No company yet"}
                    </Link>
                    <p className="text-muted">{entry.client || "No client name yet"}</p>
                  </td>
                )}
                <td className={cell}>
                  <Badge tone={entry.outcome === "failure" ? "danger" : "neutral"}>
                    {eventLabel(entry.event)}
                  </Badge>
                  <p className="text-muted">{statusText(entry)}</p>
                </td>
                <td className={cell}>
                  <p>{entry.actor}</p>
                  <p className="text-muted">{roleLabel(entry.role)}</p>
                </td>
                <td className={cell}>
                  {error && <p className="text-danger">{error}</p>}
                  {timeline &&
                    detailItems(entry.detail).map(([label, value]) => (
                      <p key={label} className="whitespace-pre-line">
                        <span className="text-muted">{label}:</span> {value}
                      </p>
                    ))}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}
