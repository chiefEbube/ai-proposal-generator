"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import {
  changedFields,
  toInput,
  validateIntake,
  type IntakeErrors,
  type IntakeInput,
} from "@/lib/intake";
import { isEditable } from "@/lib/proposal-status";
import { getProposal } from "@/lib/proposals";
import { createAdminClient } from "@/lib/supabase/admin";

export type SaveResult =
  | { status: "saved" | "unchanged"; id: string; version: number; values: IntakeInput }
  | { status: "invalid"; errors: IntakeErrors }
  | { status: "error"; message: string };

// Server actions are public endpoints, so the shape is checked too.
const request = z.object({
  id: z.guid().nullable(),
  version: z.int().min(0),
  values: z.unknown(),
});

const FAILED = "The draft was not saved. Please try again.";
const STALE =
  "Not saved: this proposal changed after you opened it. Copy anything you need, then reload the page.";
const LOCKED = "Not saved: this proposal can no longer be edited.";
const GONE = "Not saved: this proposal was not found.";

const messages: Record<string, string> = {
  PT403: "Not saved: you are not allowed to do this.",
  PT404: GONE,
  PT409: STALE,
};

const error = (message: string): SaveResult => ({ status: "error", message });

export async function saveIntake(input: {
  id: string | null;
  version: number;
  values: IntakeInput;
}): Promise<SaveResult> {
  // Outside the try: it redirects by throwing.
  const user = await requireUser();

  const parsed = request.safeParse(input);
  if (!parsed.success) return error(FAILED);
  const { id, version } = parsed.data;

  const checked = validateIntake(parsed.data.values);
  if (!checked.ok) return { status: "invalid", errors: checked.errors };
  const { values } = checked;

  // Log codes and ids only: the values are client data.
  try {
    const admin = createAdminClient();

    if (id === null) {
      const { data, error: failure } = await admin.rpc("create_proposal", {
        p_actor_id: user.id,
        p_fields: values,
      });
      if (failure) {
        console.error("Creating a proposal failed", failure.code, failure.message);
        return error(messages[failure.code] ?? FAILED);
      }
      revalidatePath("/", "layout");
      return { status: "saved", id: data.id, version: data.version, values: toInput(values) };
    }

    const current = await getProposal(id);
    if (!current) return error(GONE);

    const refuse = async (code: string, message: string) => {
      const { error: logFailure } = await admin.rpc("log_failure", {
        p_actor_id: user.id,
        p_proposal_id: id,
        p_event: "save_refused",
        p_detail: { code, message, version },
      });
      if (logFailure) {
        console.error("Logging a refused save failed", id, logFailure.code);
      }
      return error(message);
    };

    if (!isEditable(current.status)) return await refuse("PT409", LOCKED);
    if (current.version !== version) return await refuse("PT409", STALE);

    const changed = changedFields(current, values);
    if (Object.keys(changed).length === 0) {
      return { status: "unchanged", id, version, values: toInput(values) };
    }

    const { data, error: failure } = await admin.rpc("save_proposal", {
      p_actor_id: user.id,
      p_proposal_id: id,
      p_expected_version: version,
      p_change_type: "fields_edit",
      p_fields: changed,
    });
    if (failure) {
      console.error("Saving a proposal failed", id, failure.code, failure.message);
      return await refuse(failure.code, messages[failure.code] ?? FAILED);
    }
    revalidatePath("/", "layout");
    return { status: "saved", id, version: data.version, values: toInput(values) };
  } catch (thrown) {
    console.error("Saving a proposal failed", id, thrown instanceof Error ? thrown.message : "");
    return error(FAILED);
  }
}
