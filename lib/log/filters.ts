import { z } from "zod";
import { logEvents, type LogEvent } from "@/lib/log/entries";
import { proposalStatuses, type ProposalStatus } from "@/lib/proposal-status";
import { parseSearch } from "@/lib/search";

const day = z.iso.date();

const schema = z.object({
  q: z.string().optional(),
  status: z
    .enum(Object.keys(proposalStatuses) as [ProposalStatus, ...ProposalStatus[]])
    .optional(),
  event: z.enum(Object.keys(logEvents) as [LogEvent, ...LogEvent[]]).optional(),
  outcome: z.enum(["success", "failure"]).optional(),
  from: day.optional(),
  to: day.optional(),
  proposal: z.guid().optional(),
  /** Show entries older than this one. */
  before: z.coerce.number().int().positive().optional(),
});

export type LogFilters = z.infer<typeof schema>;

export type ParsedFilters =
  | { ok: true; filters: LogFilters }
  | { ok: false; message: string };

/**
 * Filters from the URL. A value that cannot be applied is an error, never
 * dropped: that would return more than was asked for.
 */
export function parseLogFilters(
  params: Record<string, string | string[] | undefined>,
): ParsedFilters {
  const given: Record<string, string> = {};
  for (const [key, value] of Object.entries(params)) {
    const first = Array.isArray(value) ? value[0] : value;
    // A submitted form sends its empty fields too.
    if (first) given[key] = first;
  }
  const parsed = schema.safeParse(given);
  if (!parsed.success) {
    const names = [...new Set(parsed.error.issues.map((i) => i.path.join(".")))];
    return { ok: false, message: `These filters are not valid: ${names.join(", ")}.` };
  }

  const filters = parsed.data;
  if (filters.q !== undefined) filters.q = parseSearch(filters.q) || undefined;
  if (filters.from && filters.to && filters.from > filters.to) {
    return { ok: false, message: "The “from” date is after the “to” date." };
  }
  return { ok: true, filters };
}

/** The filters as a query string, without the page position. */
export function filterQuery(filters: LogFilters, before?: number): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...filters, before })) {
    if (value !== undefined) query.set(key, String(value));
  }
  return query.toString();
}
