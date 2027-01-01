// Takes an approved proposal to the client. The caller has already checked that
// the actor is an admin; the database functions check it again.
import "server-only";
import {
  messageIdFor,
  proposalEmail,
  sendProposalEmail,
} from "@/lib/email/proposal-email";
import { proposalDetails } from "@/lib/pdf/details";
import { renderProposalPdf } from "@/lib/pdf/proposal-pdf";
import { contentSchema } from "@/lib/proposal/content";
import { renderProposal } from "@/lib/proposal/template";
import type { Proposal } from "@/lib/proposals";
import type { createAdminClient } from "@/lib/supabase/admin";

const BUCKET = "proposal-files";

export type DeliveryResult = { status: "ok" | "error"; message: string };

type Context = {
  admin: ReturnType<typeof createAdminClient>;
  actorId: string;
  proposal: Proposal;
};

const ok = (message: string): DeliveryResult => ({ status: "ok", message });
const failed = (message: string): DeliveryResult => ({ status: "error", message });

const pathFor = ({ id, version }: Proposal) => `proposals/${id}/v${version}.pdf`;
const describe = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).slice(0, 500);

/** One status change. True only when the database confirmed it. */
export async function transition(
  { admin, actorId, proposal }: Context,
  to: string,
  extra: Record<string, unknown> = {},
) {
  const { error } = await admin.rpc("transition_proposal", {
    p_actor_id: actorId,
    p_proposal_id: proposal.id,
    p_to: to,
    ...extra,
  });
  if (error) {
    console.error("Changing status failed", proposal.id, to, error.code, error.message);
  }
  return !error;
}

async function logFailure(
  { admin, actorId, proposal }: Context,
  event: string,
  detail: Record<string, unknown>,
) {
  const { error } = await admin.rpc("log_failure", {
    p_actor_id: actorId,
    p_proposal_id: proposal.id,
    p_event: event,
    p_detail: detail,
  });
  if (error) console.error("Logging a failure failed", proposal.id, event, error.code);
}

/** From `approved`: makes and stores the PDF, then sends it. */
export async function deliver(context: Context): Promise<DeliveryResult> {
  const { admin, proposal } = context;
  const path = pathFor(proposal);

  let pdf: Buffer;
  try {
    const content = contentSchema.parse(proposal.content);
    pdf = await renderProposalPdf(
      renderProposal(proposal, content),
      proposalDetails(proposal),
    );
    const { error } = await admin.storage
      .from(BUCKET)
      .upload(path, pdf, { contentType: "application/pdf", upsert: true });
    if (error) throw new Error(`Storing the PDF failed: ${error.message}`);
  } catch (thrown) {
    console.error("Making the PDF failed", proposal.id, describe(thrown));
    const recorded = await transition(context, "pdf_failed", {
      p_error: describe(thrown),
    });
    if (!recorded) {
      await logFailure(context, "pdf_failed", { error: describe(thrown) });
    }
    return failed(
      recorded
        ? "Approved, but the PDF could not be made. Nothing was sent. You can retry."
        : "The PDF could not be made and nothing was sent. Reload the page to see the status.",
    );
  }

  // Only one request can make this move, so only one can send.
  if (!(await transition(context, "sending", { p_pdf_path: path }))) {
    const message = "This request did not send the email. Reload the page to see the status.";
    await logFailure(context, "send_not_started", { message });
    return failed(message);
  }
  return send(context, pdf);
}

/** From `sending`. Without a PDF, sends the one stored for this version. */
export async function send(
  context: Context,
  rendered?: Buffer,
): Promise<DeliveryResult> {
  const { admin, proposal } = context;
  const messageId = messageIdFor(proposal.id, proposal.version);

  let result;
  try {
    let pdf = rendered;
    if (!pdf) {
      const { data, error } = await admin.storage.from(BUCKET).download(pathFor(proposal));
      if (error) throw new Error(`Reading the stored PDF failed: ${error.message}`);
      pdf = Buffer.from(await data.arrayBuffer());
    }
    const email = proposalEmail({
      client_name: proposal.client_name!,
      company_name: proposal.company_name!,
      salesperson_name: proposal.salesperson_name!,
    });
    result = await sendProposalEmail({
      ...email,
      to: proposal.client_email!,
      messageId,
      fileName: `Proposal for ${proposal.company_name!.replace(/[^\p{L}\p{N} .-]/gu, "_")}.pdf`,
      pdf,
    });
  } catch (thrown) {
    // Sending reports its own failures, so this happened before it.
    result = { outcome: "not_sent" as const, error: describe(thrown) };
  }

  if (result.outcome === "sent") {
    if (await transition(context, "sent", { p_email_message_id: messageId })) {
      return ok("The proposal was emailed to the client.");
    }
    await logFailure(context, "sent_not_recorded", { message_id: messageId });
    return failed(
      "The email was sent, but that could not be recorded. Do not send it again: reload the page and mark it as sent. If that button is not there yet, wait 5 minutes and reload.",
    );
  }

  console.error("Sending failed", proposal.id, result.outcome);
  if (result.outcome === "not_sent") {
    const recorded = await transition(context, "email_failed", { p_error: result.error });
    if (!recorded) await logFailure(context, "email_failed", { error: result.error });
    return failed(
      recorded
        ? `The email was not sent: ${result.error}`
        : "The email was not sent, but that could not be recorded. Reload the page.",
    );
  }
  await logFailure(context, "delivery_unknown", {
    message_id: messageId,
    error: result.error,
  });
  return failed(
    "Delivery unknown: the email may or may not have gone out. Check the mailbox before doing anything else.",
  );
}
