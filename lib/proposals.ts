import "server-only";
import { z } from "zod";
import { intakeFields, type IntakeValues } from "@/lib/intake";
import { readSuggestions, type Suggestions } from "@/lib/notes/suggestions";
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

export type Proposal = IntakeValues & {
  id: string;
  status: ProposalStatus;
  version: number;
  /** Null until first generated. Checked against contentSchema before use. */
  content: unknown;
  gaps: unknown;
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
