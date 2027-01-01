"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser, type CurrentUser } from "@/lib/auth";
import { deliver, send, transition, type DeliveryResult } from "@/lib/delivery";
import { isAllowedRecipient, messageIdFor } from "@/lib/email/proposal-email";
import { missingForGeneration, toInput, validateIntake } from "@/lib/intake";
import { checkCharacters, UnsupportedCharactersError } from "@/lib/pdf/proposal-pdf";
import type { ProposalStatus } from "@/lib/proposal-status";
import { contentSchema } from "@/lib/proposal/content";
import { hasUnconfirmed, renderProposal } from "@/lib/proposal/template";
import { canResolveDelivery, getProposal, type Proposal } from "@/lib/proposals";
import { createAdminClient } from "@/lib/supabase/admin";

export type ReviewResult = DeliveryResult;

const base = z.object({ id: z.guid(), version: z.int().min(1) });

const INVALID = "Nothing was changed. Reload the page and try again.";
const UNCONFIRMED =
  "The action could not be confirmed. Reload the page to see the status before trying again.";

const ok = (message: string): ReviewResult => ({ status: "ok", message });
const failed = (message: string): ReviewResult => ({ status: "error", message });

type Context = {
  admin: ReturnType<typeof createAdminClient>;
  actorId: string;
  proposal: Proposal;
  refuse: (message: string) => Promise<ReviewResult>;
};

/**
 * What every review action needs first: the user, their role, and the proposal
 * in the version and status they were looking at. Refusals are logged.
 */
async function review<Input extends z.infer<typeof base>>(
  schema: z.ZodType<Input>,
  input: unknown,
  rules: { event: string; adminOnly: boolean; from: ProposalStatus[] },
  run: (context: Context, input: Input, user: CurrentUser) => Promise<ReviewResult>,
): Promise<ReviewResult> {
  // Outside the try: it redirects by throwing.
  const user = await requireUser();
  const parsed = schema.safeParse(input);
  if (!parsed.success) return failed(INVALID);
  const { id, version } = parsed.data;

  try {
    const admin = createAdminClient();
    const refuse = async (message: string) => {
      const { error } = await admin.rpc("log_failure", {
        p_actor_id: user.id,
        p_proposal_id: id,
        p_event: rules.event,
        p_detail: { message, version },
      });
      if (error) console.error("Logging a refusal failed", id, rules.event, error.code);
      return failed(message);
    };

    // The role comes from the database, never from the request.
    if (rules.adminOnly && user.role !== "admin") {
      return await refuse("Only an admin can do this.");
    }
    const proposal = await getProposal(id);
    if (!proposal) return failed("This proposal was not found.");
    if (proposal.version !== version) {
      return await refuse(
        "This proposal changed after you opened it. Reload the page and check it again.",
      );
    }
    if (!rules.from.includes(proposal.status)) {
      return await refuse("The status has already changed. Reload the page.");
    }
    return await run({ admin, actorId: user.id, proposal, refuse }, parsed.data, user);
  } catch (thrown) {
    console.error("A review action failed", id, rules.event, thrown instanceof Error ? thrown.message : "");
    return failed(UNCONFIRMED);
  } finally {
    // Even a failure can have changed the status.
    revalidatePath("/", "layout");
  }
}

/** Why this proposal is not fit to go to the client, or the finished document. */
function readyDocument(proposal: Proposal) {
  const checked = validateIntake(toInput(proposal));
  if (!checked.ok || missingForGeneration(checked.values).length > 0) {
    return { ok: false as const, message: "Some required fields are missing or invalid." };
  }
  const content = contentSchema.safeParse(proposal.content);
  if (!content.success) {
    return { ok: false as const, message: "There is no readable generated text. Generate the proposal again." };
  }
  const document = renderProposal(proposal, content.data);
  try {
    checkCharacters(document);
  } catch (thrown) {
    // Anything else is a PDF fault, which approval records as pdf_failed.
    if (thrown instanceof UnsupportedCharactersError) {
      return { ok: false as const, message: `${thrown.message}. Remove these characters first.` };
    }
  }
  return { ok: true as const, document };
}

export async function submitProposal(input: { id: string; version: number }) {
  return review(
    base,
    input,
    { event: "submit_refused", adminOnly: false, from: ["draft"] },
    async (context) => {
      const ready = readyDocument(context.proposal);
      if (!ready.ok) return context.refuse(ready.message);
      return (await transition(context, "pending_approval"))
        ? ok("Submitted for approval.")
        : context.refuse("The proposal was not submitted. Reload the page and try again.");
    },
  );
}

export async function requestChanges(input: {
  id: string;
  version: number;
  comment: string;
}) {
  const comment = typeof input?.comment === "string" ? input.comment.trim() : "";
  return review(
    base.extend({ comment: z.string().min(1).max(2000) }),
    { ...input, comment: comment.replaceAll("\0", "") },
    { event: "request_changes_refused", adminOnly: true, from: ["pending_approval"] },
    async (context, { comment }) =>
      (await transition(context, "changes_requested", { p_comment: comment }))
        ? ok("Changes requested.")
        : context.refuse("The request was not saved. Reload the page and try again."),
  );
}

export async function approveProposal(input: {
  id: string;
  version: number;
  acceptUnconfirmed: boolean;
}) {
  return review(
    base.extend({ acceptUnconfirmed: z.boolean() }),
    input,
    { event: "approve_refused", adminOnly: true, from: ["pending_approval"] },
    async (context, { version, acceptUnconfirmed }) => {
      // Everything that cannot be put right once the content is locked.
      const ready = readyDocument(context.proposal);
      if (!ready.ok) return context.refuse(ready.message);
      const unconfirmed = hasUnconfirmed(ready.document);
      if (unconfirmed && !acceptUnconfirmed) {
        return context.refuse(
          "The proposal still says [To be confirmed]. Tick the box to send it like that.",
        );
      }
      if (!isAllowedRecipient(context.proposal.client_email!)) {
        return context.refuse("The client's email address is not on the recipient allowlist.");
      }

      const approved = await transition(context, "approved", {
        p_version: version,
        p_detail: { accepted_unconfirmed: unconfirmed },
      });
      if (!approved) {
        return context.refuse("The proposal was not approved and nothing was sent. Reload the page.");
      }
      return deliver(context);
    },
  );
}

export async function retryDelivery(input: { id: string; version: number }) {
  return review(
    base,
    input,
    {
      event: "retry_refused",
      adminOnly: true,
      from: ["approved", "pdf_failed", "email_failed"],
    },
    async (context) => {
      const { status } = context.proposal;
      const retryFailed = () => context.refuse("The retry did not start. Reload the page.");
      if (status === "email_failed") {
        return (await transition(context, "sending")) ? send(context) : retryFailed();
      }
      if (status === "pdf_failed" && !(await transition(context, "approved"))) {
        return retryFailed();
      }
      return deliver(context);
    },
  );
}

export async function resolveDelivery(input: {
  id: string;
  version: number;
  delivered: boolean;
}) {
  return review(
    base.extend({ delivered: z.boolean() }),
    input,
    { event: "resolve_refused", adminOnly: true, from: ["sending"] },
    async (context, { id, version, delivered }) => {
      if (!(await canResolveDelivery(context.proposal))) {
        return context.refuse("The email may still be sending. Try again in a few minutes.");
      }
      const detail = { resolved_by_admin: true };
      const done = delivered
        ? await transition(context, "sent", {
            p_email_message_id: messageIdFor(id, version),
            p_detail: detail,
          })
        : await transition(context, "email_failed", {
            p_error: "An admin confirmed that the email was not delivered.",
            p_detail: detail,
          });
      if (!done) return context.refuse("The status was not changed. Reload the page.");
      return ok(delivered ? "Marked as sent." : "Marked as not delivered. You can retry.");
    },
  );
}
