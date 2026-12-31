"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import {
  changedFields,
  missingForGeneration,
  toInput,
  validateIntake,
  type IntakeErrors,
  type IntakeInput,
} from "@/lib/intake";
import { isEditable } from "@/lib/proposal-status";
import { contentSchema, gapsSchema } from "@/lib/proposal/content";
import { generateContent, regenerateSection } from "@/lib/proposal/generate";
import { unquotedAmounts } from "@/lib/proposal/money";
import {
  mergeGaps,
  mergeSection,
  needsConfirming,
  sameDraft,
  sectionKeys,
  toDraft,
  validateDraft,
  type DraftErrors,
} from "@/lib/proposal/sections";
import { getProposal, getSource } from "@/lib/proposals";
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

export type GenerateResult =
  | { status: "generated"; version: number }
  | { status: "error"; message: string };

const generateRequest = z.object({ id: z.guid(), version: z.int().min(1) });

const KEPT = "Nothing was changed.";
const NOT_GENERATED = `The proposal was not generated. ${KEPT}`;

export async function generateProposal(input: {
  id: string;
  version: number;
}): Promise<GenerateResult> {
  // Outside the try: it redirects by throwing.
  const user = await requireUser();

  const failed = (message: string): GenerateResult => ({
    status: "error",
    message,
  });
  const parsed = generateRequest.safeParse(input);
  if (!parsed.success) return failed(NOT_GENERATED);
  const { id, version } = parsed.data;

  // Set once Claude replies, so a later failure can still be traced.
  let requestId: string | null = null;
  let saving = false;

  try {
    const admin = createAdminClient();
    const current = await getProposal(id);
    if (!current) return failed("This proposal was not found.");

    const logFailure = async (
      event: "generate_refused" | "generate_failed",
      code: string,
      message: string,
    ) => {
      const { error: failure } = await admin.rpc("log_failure", {
        p_actor_id: user.id,
        p_proposal_id: id,
        p_event: event,
        p_detail: { code, message, version, request_id: requestId },
      });
      if (failure) {
        console.error("Logging a failed generation failed", id, requestId, code, failure.code);
      }
    };
    const refuse = async (code: string, message: string) => {
      await logFailure("generate_refused", code, message);
      return failed(`${message} ${KEPT}`);
    };

    if (!isEditable(current.status)) {
      return await refuse("PT409", "This proposal can no longer be edited.");
    }
    if (current.version !== version) {
      return await refuse("PT409", "This proposal changed after you opened it. Reload the page.");
    }
    // The stored values, checked again: these are what Claude is given.
    const checked = validateIntake(toInput(current));
    if (!checked.ok || missingForGeneration(checked.values).length > 0) {
      return await refuse("PT400", "Some required fields are missing or invalid.");
    }

    // Read first: generating without the notes must not pass for success.
    const source = await getSource(id);
    const result = await generateContent(checked.values, source?.text);
    requestId = result.requestId;
    if (!result.ok) {
      await logFailure("generate_failed", result.code, result.message);
      return failed(`${result.message} ${KEPT}`);
    }

    const { content } = result;
    saving = true;
    const { data, error: failure } = await admin.rpc("save_proposal", {
      p_actor_id: user.id,
      p_proposal_id: id,
      p_expected_version: version,
      p_change_type: "generate",
      p_content: content,
      p_gaps: result.gaps,
      p_detail: {
        request_id: requestId,
        model: result.model,
        unquoted_amounts: unquotedAmounts(
          Object.values(content).flat(),
          checked.values.estimated_pricing,
        ),
      },
    });
    if (failure) {
      console.error("Saving generated content failed", id, requestId, failure.code, failure.message);
      const message =
        failure.code === "PT409"
          ? "The proposal changed while it was being generated, so the result was discarded. Reload the page."
          : "The generated proposal could not be saved.";
      await logFailure("generate_failed", failure.code, message);
      return failed(`${message} ${KEPT}`);
    }
    revalidatePath("/", "layout");
    return { status: "generated", version: data.version };
  } catch (thrown) {
    console.error("Generating failed", id, requestId, thrown instanceof Error ? thrown.message : "");
    // A save that threw may still have been applied.
    return failed(
      saving
        ? "Could not confirm that the proposal was saved. Reload the page to check."
        : NOT_GENERATED,
    );
  }
}

export type SectionResult =
  | { status: "saved" | "unchanged"; version: number }
  | { status: "invalid"; errors: DraftErrors }
  | { status: "error"; message: string };

const sectionRequest = z.object({
  id: z.guid(),
  version: z.int().min(1),
  section: z.enum(sectionKeys),
});

const NOT_SAVED = "The section was not saved. Please try again.";

/** What both section changes need first. Refusals are logged. */
async function openSection(
  actorId: string,
  request: z.infer<typeof sectionRequest>,
  refusedEvent: "edit_refused" | "regenerate_refused",
) {
  const { id, version, section } = request;
  const admin = createAdminClient();
  const current = await getProposal(id);
  if (!current) return { ok: false as const, message: "This proposal was not found." };

  const log = async (event: string, detail: Record<string, unknown>) => {
    const { error: failure } = await admin.rpc("log_failure", {
      p_actor_id: actorId,
      p_proposal_id: id,
      p_event: event,
      p_detail: { ...detail, section, version },
    });
    if (failure) {
      console.error("Logging a failed section change failed", id, event, detail.code, failure.code);
    }
  };
  const refuse = async (code: string, message: string) => {
    await log(refusedEvent, { code, message });
    return { ok: false as const, message };
  };

  if (!isEditable(current.status)) {
    return refuse("PT409", "This proposal can no longer be edited. Nothing was changed.");
  }
  if (current.version !== version) {
    return refuse(
      "PT409",
      "Nothing was changed: this proposal changed after you opened it. Copy anything you need, then reload the page.",
    );
  }
  const content = contentSchema.safeParse(current.content);
  const gaps = gapsSchema.safeParse(current.gaps);
  if (!content.success || !gaps.success) {
    return refuse("PT409", "There is no readable generated text to change. Generate the proposal again.");
  }
  return {
    ok: true as const,
    admin,
    current,
    // As stored, so untouched keys are written back exactly.
    stored: current.content as typeof content.data,
    content: content.data,
    gaps: gaps.data,
    log,
    refuse,
  };
}

export async function saveSection(input: {
  id: string;
  version: number;
  section: string;
  values: Record<string, string>;
}): Promise<SectionResult> {
  // Outside the try: it redirects by throwing.
  const user = await requireUser();

  const parsed = sectionRequest
    .extend({ values: z.record(z.string(), z.string()) })
    .safeParse(input);
  if (!parsed.success) return { status: "error", message: NOT_SAVED };
  const { values, ...request } = parsed.data;
  const { id, version, section } = request;

  const checked = validateDraft(section, values);
  if (!checked.ok) return { status: "invalid", errors: checked.errors };

  let saving = false;
  try {
    const opened = await openSection(user.id, request, "edit_refused");
    if (!opened.ok) return { status: "error", message: opened.message };

    const merged = mergeSection(opened.stored, section, checked.value);
    const draft = toDraft(merged, section);
    if (sameDraft(draft, toDraft(opened.content, section), section)) {
      return { status: "unchanged", version };
    }

    saving = true;
    const { data, error: failure } = await opened.admin.rpc("save_proposal", {
      p_actor_id: user.id,
      p_proposal_id: id,
      p_expected_version: version,
      p_change_type: "manual_edit",
      p_content: merged,
      p_gaps: needsConfirming(draft)
        ? opened.gaps
        : mergeGaps(opened.gaps, section, []),
      p_section: section,
      p_detail: {
        unquoted_amounts: unquotedAmounts(
          Object.values(merged).flat(),
          opened.current.estimated_pricing,
        ),
      },
    });
    if (failure) {
      console.error("Saving a section failed", id, section, failure.code, failure.message);
      const refused = await opened.refuse(failure.code, messages[failure.code] ?? NOT_SAVED);
      return { status: "error", message: refused.message };
    }
    revalidatePath("/", "layout");
    return { status: "saved", version: data.version };
  } catch (thrown) {
    console.error("Saving a section failed", id, section, thrown instanceof Error ? thrown.message : "");
    return {
      status: "error",
      message: saving
        ? "Could not confirm that the section was saved. Reload the page to check."
        : NOT_SAVED,
    };
  }
}

export type RegenerateResult =
  | { status: "regenerated"; version: number }
  | { status: "error"; message: string };

const NOT_REGENERATED = `The section was not regenerated. ${KEPT}`;

export async function regenerateProposalSection(input: {
  id: string;
  version: number;
  section: string;
  instruction: string;
}): Promise<RegenerateResult> {
  // Outside the try: it redirects by throwing.
  const user = await requireUser();

  const failed = (message: string): RegenerateResult => ({
    status: "error",
    message,
  });
  const parsed = sectionRequest
    .extend({ instruction: z.string().trim().max(1000) })
    .safeParse(input);
  if (!parsed.success) return failed(NOT_REGENERATED);
  const { instruction, ...request } = parsed.data;
  const { id, version, section } = request;

  // Set once Claude replies, so a later failure can still be traced.
  let requestId: string | null = null;
  let saving = false;

  try {
    const opened = await openSection(user.id, request, "regenerate_refused");
    if (!opened.ok) return failed(opened.message);

    const checked = validateIntake(toInput(opened.current));
    if (!checked.ok || missingForGeneration(checked.values).length > 0) {
      const refused = await opened.refuse("PT400", "Some required fields are missing or invalid.");
      return failed(`${refused.message} ${KEPT}`);
    }

    const source = await getSource(id);
    const result = await regenerateSection({
      source: source?.text,
      values: checked.values,
      content: opened.content,
      section,
      instruction,
    });
    requestId = result.requestId;
    if (!result.ok) {
      await opened.log("regenerate_failed", {
        code: result.code,
        message: result.message,
        request_id: requestId,
      });
      return failed(`${result.message} ${KEPT}`);
    }

    const merged = mergeSection(opened.stored, section, result.patch);
    saving = true;
    const { data, error: failure } = await opened.admin.rpc("save_proposal", {
      p_actor_id: user.id,
      p_proposal_id: id,
      p_expected_version: version,
      p_change_type: "regenerate",
      p_content: merged,
      p_gaps: mergeGaps(opened.gaps, section, result.questions),
      p_section: section,
      p_detail: {
        request_id: requestId,
        model: result.model,
        unquoted_amounts: unquotedAmounts(
          Object.values(merged).flat(),
          checked.values.estimated_pricing,
        ),
      },
    });
    if (failure) {
      console.error("Saving a regenerated section failed", id, requestId, failure.code, failure.message);
      const message =
        failure.code === "PT409"
          ? "The proposal changed while the section was being written, so the result was discarded. Reload the page."
          : "The regenerated section could not be saved.";
      await opened.log("regenerate_failed", {
        code: failure.code,
        message,
        request_id: requestId,
      });
      return failed(`${message} ${KEPT}`);
    }
    revalidatePath("/", "layout");
    return { status: "regenerated", version: data.version };
  } catch (thrown) {
    console.error("Regenerating failed", id, section, requestId, thrown instanceof Error ? thrown.message : "");
    return failed(
      saving
        ? "Could not confirm that the section was saved. Reload the page to check."
        : NOT_REGENERATED,
    );
  }
}
