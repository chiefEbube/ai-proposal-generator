import { requireUser } from "@/lib/auth";
import { logCsv } from "@/lib/log/csv";
import { parseLogFilters } from "@/lib/log/filters";
import { LOG_MAX_ROWS, readWholeLog } from "@/lib/log/query";
import { getProposal } from "@/lib/proposals";

function refuse(status: number, message: string) {
  return new Response(message, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "private, no-store",
    },
  });
}

/** The filtered log, or one proposal's history, as a CSV file. */
export async function GET(request: Request) {
  await requireUser();
  const parsed = parseLogFilters(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!parsed.ok) return refuse(400, parsed.message);
  // The export is every matching row, wherever the screen had got to.
  const filters = { ...parsed.filters, before: undefined };

  try {
    // An empty file for someone else's proposal would read as "no history".
    if (filters.proposal && !(await getProposal(filters.proposal))) {
      return refuse(404, "This proposal was not found.");
    }
    // A single history reads forwards; the whole log newest first.
    const entries = await readWholeLog(filters, {
      ascending: Boolean(filters.proposal),
    });
    if (!entries) {
      return refuse(
        422,
        `No file was made: more than ${LOG_MAX_ROWS} entries match. Narrow the dates or other filters.`,
      );
    }
    const name = `proposal-log-${new Date().toISOString().slice(0, 10)}.csv`;
    return new Response(logCsv(entries), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("Exporting the log failed:", error);
    return refuse(500, "The log could not be exported. Try again.");
  }
}
