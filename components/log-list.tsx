import Link from "next/link";
import { StatusBadge } from "@/components/status-badge";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  detailItems,
  errorText,
  eventLabel,
  logTime,
  roleLabel,
  statusText,
  type LogEntry,
} from "@/lib/log/entries";

const cell =
  "block p-0 whitespace-normal wrap-anywhere md:table-cell md:p-3 md:align-top";
const heading = "h-auto p-3 whitespace-normal text-muted-foreground";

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
    <Card className="py-0">
      <Table className="block md:table">
        <TableHeader className="hidden md:table-header-group">
          <TableRow className="hover:bg-transparent">
            <TableHead scope="col" className={heading}>Time (UTC)</TableHead>
            {!timeline && (
              <TableHead scope="col" className={heading}>Proposal and client</TableHead>
            )}
            <TableHead scope="col" className={heading}>Event and status</TableHead>
            <TableHead scope="col" className={heading}>Actor and role</TableHead>
            <TableHead scope="col" className={heading}>
              {timeline ? "Details" : "Error detail"}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className="block md:table-row-group">
          {entries.map((entry) => {
            const error = errorText(entry);
            return (
              <TableRow
                key={entry.id}
                className="flex flex-col gap-1 p-4 hover:bg-transparent md:table-row"
              >
                <TableCell className={`${cell} text-muted-foreground md:w-32`}>
                  {logTime(entry.createdAt)}
                  <span className="md:hidden"> UTC</span>
                </TableCell>
                {!timeline && (
                  <TableCell className={cell}>
                    <Link
                      href={`/log/${entry.proposalId}`}
                      className="font-medium text-primary underline"
                    >
                      {entry.company || "No company yet"}
                    </Link>
                    <p className="text-muted-foreground">
                      {entry.client || "No client name yet"}
                    </p>
                  </TableCell>
                )}
                <TableCell className={cell}>
                  <StatusBadge tone={entry.outcome === "failure" ? "danger" : "neutral"}>
                    {eventLabel(entry.event)}
                  </StatusBadge>
                  <p className="text-muted-foreground">{statusText(entry)}</p>
                </TableCell>
                <TableCell className={cell}>
                  <p>{entry.actor}</p>
                  <p className="text-muted-foreground">{roleLabel(entry.role)}</p>
                </TableCell>
                <TableCell className={cell}>
                  {error && <p className="text-destructive">{error}</p>}
                  {timeline &&
                    detailItems(entry.detail).map(([label, value]) => (
                      <p key={label} className="whitespace-pre-line">
                        <span className="text-muted-foreground">{label}:</span> {value}
                      </p>
                    ))}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Card>
  );
}
