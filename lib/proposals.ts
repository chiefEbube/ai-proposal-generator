import "server-only";
import type { ProposalStatus } from "@/lib/proposal-status";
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

const columns = "id, client_name, company_name, status, updated_at";

// Both use the signed-in user's client, so row level security limits the rows.
// A failed query throws: it must never look like an empty list.

export async function listProposals(search: string): Promise<ProposalRow[]> {
  const supabase = await createClient();
  let query = supabase
    .from("proposals")
    .select(columns)
    .order("updated_at", { ascending: false })
    .limit(LIST_LIMIT);
  if (search) query = query.or(searchFilter(search));

  const { data, error } = await query;
  if (error) {
    throw new Error(`Listing proposals failed: ${error.code} ${error.message}`);
  }
  return data as ProposalRow[];
}

/** Proposals waiting for review, longest waiting first. */
export async function listPendingApprovals(): Promise<ProposalRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("proposals")
    // approved_by also points at profiles, so name the relationship.
    .select(`${columns}, owner:profiles!proposals_owner_id_fkey(full_name)`)
    .eq("status", "pending_approval")
    .order("updated_at", { ascending: true })
    .limit(LIST_LIMIT);
  if (error) {
    throw new Error(`Listing approvals failed: ${error.code} ${error.message}`);
  }
  return data as unknown as ProposalRow[];
}
