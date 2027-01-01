import "server-only";
import { z } from "zod";
import { intakeFields, type IntakeValues } from "@/lib/intake";
import { readSuggestions, type Suggestions } from "@/lib/notes/suggestions";
import type { ProposalDateOrder, ProposalStatus } from "@/lib/proposal-status";
import { searchFilter } from "@/lib/search";
import { createClient } from "@/lib/supabase/server";

export const LIST_LIMIT = 100;

export type ProposalRow = {
  id: string;
  client_name: string | null;
  company_name: string | null;
  status: ProposalStatus;
  updated_at: string;
  owner?: { full_name: string } | null;
};

export type ProposalListPage = {
  proposals: ProposalRow[];
  hasNextPage: boolean;
};

const columns = "id, client_name, company_name, status, updated_at";

// Both use the signed-in user's client, so row level security limits the rows.
// A failed query throws: it must never look like an empty list.

export async function listProposals({
  search,
  status,
  sort,
  page,
}: {
  search: string;
  status?: ProposalStatus;
  sort: ProposalDateOrder;
  page: number;
}): Promise<ProposalListPage> {
  const supabase = await createClient();
  let query = supabase
    .from("proposals")
    .select(columns, { count: "exact" })
    .order("updated_at", { ascending: sort === "oldest" })
    .order("id", { ascending: true });
  if (search) query = query.or(searchFilter(search));
  if (status) query = query.eq("status", status);

  const start = (page - 1) * LIST_LIMIT;
  const { data, error, count } = await query.range(start, start + LIST_LIMIT - 1);
  if (error) {
    throw new Error(`Listing proposals failed: ${error.code} ${error.message}`);
  }
  return { proposals: data as ProposalRow[], hasNextPage: (count ?? 0) > start + LIST_LIMIT };
}

/** Proposals waiting for review, oldest waiting first by default. */
export async function listPendingApprovals({
  sort,
  page,
}: {
  sort: ProposalDateOrder;
  page: number;
}): Promise<ProposalListPage> {
  const supabase = await createClient();
  const { data, error, count } = await supabase
    .from("proposals")
    // approved_by also points at profiles, so name the relationship.
    .select(`${columns}, owner:profiles!proposals_owner_id_fkey(full_name)`, { count: "exact" })
    .eq("status", "pending_approval")
    .order("updated_at", { ascending: sort === "oldest" })
    .order("id", { ascending: true })
    .range((page - 1) * LIST_LIMIT, (page - 1) * LIST_LIMIT + LIST_LIMIT - 1);
  if (error) {
    throw new Error(`Listing approvals failed: ${error.code} ${error.message}`);
  }
  const start = (page - 1) * LIST_LIMIT;
  return {
    proposals: data as unknown as ProposalRow[],
    hasNextPage: (count ?? 0) > start + LIST_LIMIT,
  };
}

export type Proposal = IntakeValues & {
  id: string;
  status: ProposalStatus;
  version: number;
  /** Null until first generated. Checked against contentSchema before use. */
  content: unknown;
  gaps: unknown;
  updated_at: string;
  last_error: string | null;
  sent_at: string | null;
  approved_at: string | null;
};

/** Null when it does not exist or this user may not see it. */
export async function getProposal(id: string): Promise<Proposal | null> {
  // Anything else would be a database error rather than "not found".
  if (!z.guid().safeParse(id).success) return null;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("proposals")
    .select(
      [
        "id",
        "status",
        "version",
        "content",
        "gaps",
        "updated_at",
        "last_error",
        "sent_at",
        "approved_at",
        ...intakeFields.map((f) => f.key),
      ].join(),
    )
    .eq("id", id)
    .maybeSingle();
  if (error) {
    throw new Error(`Reading the proposal failed: ${error.code} ${error.message}`);
  }
  return data as unknown as Proposal | null;
}

export type Source = {
  kind: "pasted" | "file";
  fileName: string | null;
  text: string;
  /** Null when the pre-fill failed. */
  suggestions: Suggestions | null;
};

/** The meeting notes a proposal started from, or null if there were none. */
export async function getSource(proposalId: string): Promise<Source | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("source_materials")
    .select("kind, file_name, extracted_text, suggestions")
    .eq("proposal_id", proposalId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    throw new Error(`Reading the notes failed: ${error.code} ${error.message}`);
  }
  if (!data) return null;
  return {
    kind: data.kind,
    fileName: data.file_name,
    text: data.extracted_text,
    suggestions: readSuggestions(data.suggestions),
  };
}

/** The admin's comment, until the proposal is submitted again. */
export async function getReviewComment(proposalId: string): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("proposal_log")
    .select("event, detail")
    .eq("proposal_id", proposalId)
    .eq("outcome", "success")
    .in("event", ["changes_requested", "submitted"])
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    throw new Error(`Reading the review comment failed: ${error.code} ${error.message}`);
  }
  if (data?.event !== "changes_requested") return null;
  return (data.detail as { comment?: string } | null)?.comment ?? null;
}

// Longer than a send can run: the page's maxDuration is 300 seconds.
const SEND_LIMIT_MS = 5 * 60_000;

/**
 * Whether an admin may settle a proposal left in `sending`. Not while the send
 * may still be running, or it could be marked failed and then sent twice.
 */
export async function canResolveDelivery(
  proposal: Pick<Proposal, "id" | "status" | "updated_at">,
): Promise<boolean> {
  if (proposal.status !== "sending") return false;
  if (Date.now() - Date.parse(proposal.updated_at) > SEND_LIMIT_MS) return true;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("proposal_log")
    .select("event")
    .eq("proposal_id", proposal.id)
    .in("event", ["sending", "email_retry", "delivery_unknown", "sent_not_recorded"])
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    throw new Error(`Reading the delivery log failed: ${error.code} ${error.message}`);
  }
  return data?.event === "delivery_unknown" || data?.event === "sent_not_recorded";
}
