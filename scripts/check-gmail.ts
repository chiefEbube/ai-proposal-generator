// Throwaway check: sends one test email from GMAIL_USER to itself.
import nodemailer from "nodemailer";
import { parseEnv } from "../lib/env-schema";
import { runCheck } from "./run-check";

runCheck("Gmail SMTP", async () => {
  const env = parseEnv(process.env, ["GMAIL_USER", "GMAIL_APP_PASSWORD"]);
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user: env.GMAIL_USER, pass: env.GMAIL_APP_PASSWORD },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });

  await transporter.verify();
  console.log("Signed in to Gmail.");

  const info = await transporter.sendMail({
    from: env.GMAIL_USER,
    to: env.GMAIL_USER,
    subject: "Koya Talent Proposals: SMTP test",
    text: "If you can read this, Gmail SMTP works.",
  });
  if (info.accepted.length !== 1) {
    throw new Error(`Gmail did not accept the message: ${info.response}`);
  }
  console.log(`Accepted by Gmail: ${info.messageId}`);
  console.log("Now check that inbox to confirm it arrived.");
});
