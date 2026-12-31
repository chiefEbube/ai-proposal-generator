// The client email (docs/client-email-template.md) and its delivery. Server only.
import nodemailer from "nodemailer";
import { getEnv } from "@/lib/env";

export function messageIdFor(proposalId: string, version: number) {
  return `<proposal-${proposalId}-v${version}@koya-proposals.local>`;
}

/** An empty allowlist means no restriction. */
export function isAllowedRecipient(address: string) {
  const allowed = getEnv().EMAIL_RECIPIENT_ALLOWLIST;
  return allowed.length === 0 || allowed.includes(address.trim().toLowerCase());
}

// A line break in a header or a name would start a new line in the email.
const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

export function proposalEmail(values: {
  client_name: string;
  company_name: string;
  salesperson_name: string;
}) {
  return {
    subject: `Proposal for ${oneLine(values.company_name)}`,
    text: [
      `Hi ${oneLine(values.client_name)},`,
      "Thanks again for taking the time to speak with us. Based on our conversation, we have put together a customized proposal for your review.",
      "Please find the customized proposal attached for your review.",
      "This document outlines the project scope, timeline, pricing details, and recommended approach.",
      "If you have any questions or would like to make adjustments, feel free to reach out. We are happy to iterate with you.",
      "Looking forward to hearing your thoughts.",
      "Best regards,",
      oneLine(values.salesperson_name),
      "Koya Talent",
    ].join("\n\n"),
  };
}

export type SendResult =
  | { outcome: "sent" }
  | { outcome: "not_sent" | "unknown"; error: string };

// Nodemailer raises these before the server can have taken the message.
const NEVER_SENT = new Set(["EAUTH", "ENOAUTH", "EDNS", "EENVELOPE", "ETLS"]);

/**
 * A 4xx or 5xx reply is the server refusing the message. A timeout or a lost
 * connection looks the same before and after the message was handed over, so
 * those are not known.
 */
export function wasNeverSent(error: unknown) {
  const { code, responseCode } = (error ?? {}) as {
    code?: string;
    responseCode?: number;
  };
  return (responseCode ?? 0) >= 400 || NEVER_SENT.has(code ?? "");
}

const describe = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).slice(0, 500);

export async function sendProposalEmail(input: {
  to: string;
  subject: string;
  text: string;
  messageId: string;
  fileName: string;
  pdf: Buffer;
}): Promise<SendResult> {
  if (!isAllowedRecipient(input.to)) {
    return {
      outcome: "not_sent",
      error: "The client's email address is not on the recipient allowlist.",
    };
  }
  const env = getEnv();
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user: env.GMAIL_USER, pass: env.GMAIL_APP_PASSWORD },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 60_000,
  });

  // Signing in first: whatever fails here, no message has left.
  try {
    await transporter.verify();
  } catch (error) {
    return { outcome: "not_sent", error: describe(error) };
  }

  try {
    const info = await transporter.sendMail({
      from: { name: "Koya Talent", address: env.GMAIL_USER },
      // As an object, the address cannot be read as a list of addresses.
      to: { name: "", address: input.to },
      subject: input.subject,
      text: input.text,
      messageId: input.messageId,
      attachments: [
        {
          filename: input.fileName,
          content: input.pdf,
          contentType: "application/pdf",
        },
      ],
    });
    if (info.accepted.length !== 1) {
      return { outcome: "not_sent", error: `Not accepted: ${info.response}` };
    }
    return { outcome: "sent" };
  } catch (error) {
    return {
      outcome: wasNeverSent(error) ? "not_sent" : "unknown",
      error: describe(error),
    };
  }
}
