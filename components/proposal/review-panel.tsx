"use client";

// Submitting, reviewing and delivering: what the status allows this user to do.
import { useId, useLayoutEffect, useState, useTransition } from "react";
import {
  approveProposal,
  requestChanges,
  resolveDelivery,
  retryDelivery,
  submitProposal,
  type ReviewResult,
} from "@/app/(app)/proposals/review-actions";
import { useProposalEditing } from "@/components/proposal/proposal-editing";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TextareaField } from "@/components/ui/input";
import type { ProposalStatus } from "@/lib/proposal-status";

export type ReviewPanelProps = {
  status: ProposalStatus;
  isAdmin: boolean;
  hasContent: boolean;
  clientEmail: string | null;
  /** The text the client would read still says [To be confirmed]. */
  unconfirmed: boolean;
  comment: string | null;
  lastError: string | null;
  sentAt: string | null;
  messageId: string;
  canResolve: boolean;
};

export function ReviewPanel(props: ReviewPanelProps) {
  const { status, isAdmin } = props;
  const editing = useProposalEditing();
  const uid = useId();
  const [accepted, setAccepted] = useState(false);
  const [comment, setComment] = useState("");
  const [result, setResult] = useState<ReviewResult>();
  const [pending, startTransition] = useTransition();

  // Next keeps this page's state when you leave; old messages should not return.
  useLayoutEffect(() => () => setResult(undefined), []);
  // A tick is for the text it was given for.
  const [tickedVersion, setTickedVersion] = useState(editing.version);
  if (tickedVersion !== editing.version) {
    setTickedVersion(editing.version);
    setAccepted(false);
  }

  const id = editing.id;
  if (!id) return null;
  const request = { id, version: editing.version };

  const unsaved = editing.formDirty || Object.keys(editing.drafts).length > 0;
  const busy = pending || editing.formBusy || editing.working !== null;
  const blocked = busy || unsaved;

  function run(action: () => Promise<ReviewResult>) {
    if (busy) return;
    setResult(undefined);
    startTransition(async () => {
      try {
        const outcome = await action();
        setResult(outcome);
        if (outcome.status === "ok") setComment("");
      } catch {
        setResult({
          status: "error",
          message:
            "Could not reach the server, so this is not confirmed. Reload the page to check.",
        });
      }
    });
  }

  const commentCard = props.comment &&
    (status === "draft" || status === "changes_requested") && (
      <div className="flex flex-col gap-1">
        <h3 className="font-semibold">Changes requested</h3>
        <p className="whitespace-pre-line wrap-anywhere">{props.comment}</p>
        {status === "changes_requested" && (
          <p className="text-muted">
            Make the changes and save them, then submit again.
          </p>
        )}
      </div>
    );

  let body = null;
  if (status === "draft" && props.hasContent) {
    body = (
      <Button
        type="button"
        className="self-start"
        disabled={blocked}
        onClick={() => run(() => submitProposal(request))}
      >
        {pending ? "Submitting…" : "Submit for approval"}
      </Button>
    );
  } else if (status === "pending_approval" && isAdmin) {
    body = (
      <>
        <p className="wrap-anywhere">
          Approving emails this version to <strong>{props.clientEmail}</strong>.
          It cannot be changed afterwards.
        </p>
        {props.unconfirmed && (
          <label className="flex items-start gap-2 rounded-control bg-danger-soft p-3 text-danger">
            <input
              type="checkbox"
              className="mt-1"
              checked={accepted}
              onChange={(e) => setAccepted(e.target.checked)}
            />
            The proposal still says [To be confirmed], and the client will see
            it. Send it like that.
          </label>
        )}
        <Button
          type="button"
          className="self-start"
          disabled={blocked || (props.unconfirmed && !accepted)}
          onClick={() =>
            run(() => approveProposal({ ...request, acceptUnconfirmed: accepted }))
          }
        >
          {pending ? "Working…" : "Approve and send"}
        </Button>
        <TextareaField
          id={`${uid}-comment`}
          name="comment"
          label="What should change?"
          maxLength={2000}
          value={comment}
          readOnly={busy}
          onChange={(e) => setComment(e.target.value)}
        />
        <Button
          type="button"
          variant="secondary"
          className="self-start"
          disabled={blocked || !comment.trim()}
          onClick={() => run(() => requestChanges({ ...request, comment }))}
        >
          Request changes
        </Button>
      </>
    );
  } else if (status === "approved" || status === "pdf_failed" || status === "email_failed") {
    body = (
      <>
        <p>
          {status === "approved"
            ? "Approved, but not sent yet."
            : status === "pdf_failed"
              ? "Approved, but the PDF could not be made. Nothing was sent."
              : "Approved, but the email was not sent."}
        </p>
        {props.lastError && (
          <p className="text-danger wrap-anywhere">{props.lastError}</p>
        )}
        {isAdmin && (
          <Button
            type="button"
            className="self-start"
            disabled={busy}
            onClick={() => run(() => retryDelivery(request))}
          >
            {pending ? "Sending…" : status === "approved" ? "Send now" : "Retry"}
          </Button>
        )}
      </>
    );
  } else if (status === "sending") {
    body = (
      <>
        <h3 className="font-semibold">
          {props.canResolve ? "Delivery unknown" : "Sending"}
        </h3>
        <p>
          {props.canResolve
            ? "The email may or may not have gone out. An admin should check the sending mailbox before anything else is done."
            : "The email is being sent. Reload in a few minutes if this does not change."}
        </p>
        <p className="text-muted wrap-anywhere">Message-ID: {props.messageId}</p>
        {isAdmin && props.canResolve && (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={busy}
              onClick={() => run(() => resolveDelivery({ ...request, delivered: true }))}
            >
              Mark as sent
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => run(() => resolveDelivery({ ...request, delivered: false }))}
            >
              Mark as not delivered
            </Button>
          </div>
        )}
      </>
    );
  } else if (status === "sent") {
    body = (
      <p className="wrap-anywhere">
        Sent to {props.clientEmail}
        {props.sentAt &&
          ` on ${new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" }).format(new Date(props.sentAt))} UTC`}
        .
      </p>
    );
  }

  if (!body && !commentCard && !result) return null;
  return (
    <Card className="flex min-w-0 flex-col gap-3 p-4">
      <h2 className="text-base font-semibold">Approval and delivery</h2>
      {commentCard}
      {body}
      {unsaved && (status === "draft" || status === "pending_approval") && (
        <p className="text-muted">Save or discard your edits first.</p>
      )}
      {result && (
        <p
          role={result.status === "error" ? "alert" : "status"}
          className={
            result.status === "error"
              ? "rounded-control bg-danger-soft p-3 text-danger"
              : "font-medium"
          }
        >
          {result.message}
        </p>
      )}
    </Card>
  );
}
