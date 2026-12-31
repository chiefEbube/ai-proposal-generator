import "server-only";
import type { LogEntry } from "@/lib/log/entries";
import type { LogFilters } from "@/lib/log/filters";
import { searchFilter } from "@/lib/search";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const LOG_PAGE_SIZE = 100;
/** The most rows one export or timeline holds. */
export const LOG_MAX_ROWS = 10_000;

const BATCH = 500;

type Row = {
  id: number;
  proposal_id: string;
  created_at: string;
  event: string;
  outcome: LogEntry["outcome"];
  actor_id: string | null;
  actor_role: LogEntry["role"];
  from_status: LogEntry["from"];
  to_status: LogEntry["to"];
  detail: unknown;
  proposals: { client_name: string | null; company_name: string | null };
};

// Read as the signed-in user, so row level security limits a salesperson to the
// log of their own proposals. A failed query throws: it must never look like an
// empty log.
async function readRows(
  filters: LogFilters,
  { ascending, cursor, limit }: { ascending: boolean; cursor?: number; limit: number },
): Promise<Row[]> {
  const supabase = await createClient();
  let query = supabase
    .from("proposal_log")
    .select(
      "id, proposal_id, created_at, event, outcome, actor_id, actor_role, from_status, to_status, detail, proposals!inner(client_name, company_name, status)",
    )
    .order("id", { ascending })
    .limit(limit);
  if (cursor !== undefined) {
    query = ascending ? query.gt("id", cursor) : query.lt("id", cursor);
  }
  if (filters.proposal) query = query.eq("proposal_id", filters.proposal);
  if (filters.event) query = query.eq("event", filters.event);
  if (filters.outcome) query = query.eq("outcome", filters.outcome);
  if (filters.status) query = query.eq("proposals.status", filters.status);
  if (filters.q) {
    query = query.or(searchFilter(filters.q), { referencedTable: "proposals" });
  }
  // Whole days in UTC, both ends included.
  if (filters.from) query = query.gte("created_at", `${filters.from}T00:00:00Z`);
  if (filters.to) {
    const end = new Date(`${filters.to}T00:00:00Z`);
    end.setUTCDate(end.getUTCDate() + 1);
    query = query.lt("created_at", end.toISOString());
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Reading the log failed: ${error.code} ${error.message}`);
  }
  return data as unknown as Row[];
}

/**
 * A salesperson may not read other profiles, which would leave an admin's
 * approval without a name. Only the names of actors in rows the user was
 * already allowed to read are looked up.
 */
async function toEntries(rows: Row[]): Promise<LogEntry[]> {
  const ids = [...new Set(rows.flatMap((r) => (r.actor_id ? [r.actor_id] : [])))];
  const names = new Map<string, string>();
  if (ids.length > 0) {
    const { data, error } = await createAdminClient()
      .from("profiles")
      .select("id, full_name")
      .in("id", ids);
    if (error) {
      throw new Error(`Reading the actors failed: ${error.code} ${error.message}`);
    }
    for (const profile of data) names.set(profile.id, profile.full_name);
  }

  return rows.map((r) => ({
    id: r.id,
    proposalId: r.proposal_id,
    createdAt: r.created_at,
    company: r.proposals.company_name,
    client: r.proposals.client_name,
    event: r.event,
    outcome: r.outcome,
    actor: (r.actor_id && names.get(r.actor_id)) || "Unknown",
    role: r.actor_role,
    from: r.from_status,
    to: r.to_status,
    detail: r.detail,
  }));
}

/** One page, newest first. `older` is where the next page starts. */
export async function listLog(filters: LogFilters) {
  // One extra row shows whether there is another page.
  const rows = await readRows(filters, {
    ascending: false,
    cursor: filters.before,
    limit: LOG_PAGE_SIZE + 1,
  });
  const page = rows.slice(0, LOG_PAGE_SIZE);
  return {
    entries: await toEntries(page),
    older: rows.length > LOG_PAGE_SIZE ? page.at(-1)!.id : undefined,
  };
}

/**
 * Every matching entry, or null when there are more than LOG_MAX_ROWS, so a
 * long history is never silently cut short.
 */
export async function readWholeLog(
  filters: LogFilters,
  { ascending }: { ascending: boolean },
): Promise<LogEntry[] | null> {
  const rows: Row[] = [];
  // Until a batch is empty: the API may return fewer rows than asked for.
  for (;;) {
    const batch = await readRows(filters, {
      ascending,
      cursor: rows.at(-1)?.id,
      limit: BATCH,
    });
    if (batch.length === 0) return toEntries(rows);
    rows.push(...batch);
    if (rows.length > LOG_MAX_ROWS) return null;
  }
}
