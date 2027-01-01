import { beforeEach, describe, expect, it, vi } from "vitest";
import { toInput, validateIntake } from "@/lib/intake";
import {
  approveProposal,
  requestChanges,
  resolveDelivery,
  retryDelivery,
  submitProposal,
} from "./review-actions";

const ID = "11111111-1111-4111-8111-111111111111";
const mocks = vi.hoisted(() => ({
  role: "admin",
  allowlist: [] as string[],
  render: vi.fn(),
  upload: vi.fn(),
  download: vi.fn(),
  verify: vi.fn(),
  sendMail: vi.fn(),
  canResolve: vi.fn(),
  events: [] as string[],
  failing: "" as string,
  row: {} as Record<string, unknown>,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  requireUser: async () => ({ id: "session-user", role: mocks.role }),
}));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({
    GMAIL_USER: "sender@example.com",
    GMAIL_APP_PASSWORD: "x".repeat(16),
    EMAIL_RECIPIENT_ALLOWLIST: mocks.allowlist,
  }),
}));
vi.mock("nodemailer", () => ({
  default: {
    createTransport: () => ({ verify: mocks.verify, sendMail: mocks.sendMail }),
  },
}));
vi.mock("@/lib/pdf/proposal-pdf", () => ({
  renderProposalPdf: mocks.render,
  checkCharacters: () => {},
  UnsupportedCharactersError: class extends Error {},
}));
vi.mock("@/lib/proposals", () => ({
  getProposal: async () => ({ ...mocks.row }),
  canResolveDelivery: mocks.canResolve,
}));

// The database's status rules (20261230000003_functions.sql), which
// scripts/test-db.ts checks against real Postgres.
const legal = [
  "draft>pending_approval", "pending_approval>changes_requested",
  "pending_approval>approved", "approved>pdf_failed", "pdf_failed>approved",
  "approved>sending", "sending>sent", "sending>email_failed", "email_failed>sending",
];
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: async (name: string, args: Record<string, string>) => {
      if (name === "log_failure") {
        mocks.events.push(args.p_event);
        return { error: null };
      }
      const move = `${mocks.row.status}>${args.p_to}`;
      if (mocks.failing === args.p_to || !legal.includes(move)) {
        return { error: { code: "PT409", message: move } };
      }
      mocks.row.status = args.p_to;
      mocks.events.push(args.p_to);
      return { error: null };
    },
    storage: {
      from: () => ({ upload: mocks.upload, download: mocks.download }),
    },
  }),
}));

function stored(overrides = {}) {
  const result = validateIntake(
    toInput({
      client_name: "Ada",
      client_email: "ada@example.com",
      company_name: "Acme",
      date_of_call: "2026-12-30",
      salesperson_name: "Tunde",
      client_needs_summary: "Needs",
      project_scope: "Scope",
      goals_and_objectives: "Goals",
      recommended_services: "Services",
      proposed_timeline: "Six weeks",
      estimated_pricing: "$4,000",
    }),
  );
  if (!result.ok) throw new Error("bad fixture");
  return {
    ...result.values,
    id: ID,
    status: "pending_approval",
    version: 3,
    updated_at: new Date().toISOString(),
    content: {
      needs_summary: "Needs",
      goals_phrase: "grow",
      project_scope: "Scope",
      recommended_approach: "Approach",
      deliverables: ["One"],
    },
    ...overrides,
  };
}
const request = { id: ID, version: 3 };
const approve = (extra = {}) =>
  approveProposal({ ...request, acceptUnconfirmed: false, ...extra });
const smtpError = (fields: object) => Object.assign(new Error("smtp"), fields);

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  Object.assign(mocks, { role: "admin", allowlist: [], events: [], failing: "" });
  mocks.row = stored();
  mocks.render.mockResolvedValue(Buffer.from("%PDF"));
  mocks.upload.mockResolvedValue({ error: null });
  mocks.download.mockResolvedValue({ data: new Blob(["%PDF"]), error: null });
  mocks.verify.mockResolvedValue(true);
  mocks.sendMail.mockResolvedValue({ accepted: ["ada@example.com"] });
  mocks.canResolve.mockResolvedValue(true);
});

describe("approval", () => {
  it("stores the PDF, emails it once and marks it sent", async () => {
    await expect(approve()).resolves.toMatchObject({ status: "ok" });
    expect(mocks.events).toEqual(["approved", "sending", "sent"]);
    expect(mocks.upload).toHaveBeenCalledWith(
      `proposals/${ID}/v3.pdf`, expect.anything(), expect.anything(),
    );
    expect(mocks.sendMail).toHaveBeenCalledTimes(1);
    expect(mocks.sendMail.mock.calls[0][0]).toMatchObject({
      to: { address: "ada@example.com" },
      subject: "Proposal for Acme",
      messageId: `<proposal-${ID}-v3@koya-proposals.local>`,
    });
  });

  it("sends one email for a double click", async () => {
    const results = await Promise.all([approve(), approve()]);
    expect(results.map((r) => r.status).sort()).toEqual(["error", "ok"]);
    expect(mocks.sendMail).toHaveBeenCalledTimes(1);
  });

  it("refuses a salesperson on every admin action, and logs it", async () => {
    mocks.role = "salesperson";
    const attempts = [
      () => approve(),
      () => requestChanges({ ...request, comment: "No" }),
      () => retryDelivery(request),
      () => resolveDelivery({ ...request, delivered: false }),
    ];
    for (const attempt of attempts) {
      await expect(attempt()).resolves.toMatchObject({
        status: "error",
        message: "Only an admin can do this.",
      });
    }
    expect(mocks.events).toEqual([
      "approve_refused", "request_changes_refused", "retry_refused", "resolve_refused",
    ]);
    expect(mocks.sendMail).not.toHaveBeenCalled();
  });

  it("refuses a stale version", async () => {
    mocks.row = stored({ version: 4 });
    await expect(approve()).resolves.toMatchObject({ status: "error" });
    expect(mocks.events).toEqual(["approve_refused"]);
    expect(mocks.sendMail).not.toHaveBeenCalled();
  });

  it("needs a tick while something is to be confirmed", async () => {
    mocks.row = stored({ estimated_pricing: null });
    await expect(approve()).resolves.toMatchObject({ status: "error" });
    expect(mocks.row.status).toBe("pending_approval");
    await expect(approve({ acceptUnconfirmed: true })).resolves.toMatchObject({
      status: "ok",
    });
  });

  it("refuses a recipient off the allowlist before locking the content", async () => {
    mocks.allowlist = ["me@example.com"];
    await expect(approve()).resolves.toMatchObject({ status: "error" });
    expect(mocks.row.status).toBe("pending_approval");
    expect(mocks.sendMail).not.toHaveBeenCalled();
  });
});

describe("failures", () => {
  it.each([
    ["rendering", () => mocks.render.mockRejectedValue(new Error("font"))],
    ["storing", () => mocks.upload.mockResolvedValue({ error: { message: "full" } })],
  ])("records pdf_failed when %s fails, and retry sends", async (_name, broken) => {
    broken();
    await expect(approve()).resolves.toMatchObject({ status: "error" });
    expect(mocks.row.status).toBe("pdf_failed");
    expect(mocks.sendMail).not.toHaveBeenCalled();

    mocks.render.mockResolvedValue(Buffer.from("%PDF"));
    mocks.upload.mockResolvedValue({ error: null });
    await expect(retryDelivery(request)).resolves.toMatchObject({ status: "ok" });
    expect(mocks.row.status).toBe("sent");
  });

  it("records email_failed for a bad password, and retry sends the stored PDF", async () => {
    mocks.verify.mockRejectedValueOnce(smtpError({ code: "EAUTH" }));
    await expect(approve()).resolves.toMatchObject({ status: "error" });
    expect(mocks.row.status).toBe("email_failed");
    expect(mocks.sendMail).not.toHaveBeenCalled();

    await expect(retryDelivery(request)).resolves.toMatchObject({ status: "ok" });
    expect(mocks.download).toHaveBeenCalledWith(`proposals/${ID}/v3.pdf`);
    expect(mocks.render).toHaveBeenCalledTimes(1);
  });

  it("records email_failed when the server refuses the message", async () => {
    mocks.sendMail.mockRejectedValue(smtpError({ code: "EMESSAGE", responseCode: 552 }));
    await approve();
    expect(mocks.row.status).toBe("email_failed");
  });

  it("stays in sending when the outcome is unknown, and cannot be retried", async () => {
    mocks.sendMail.mockRejectedValue(smtpError({ code: "ETIMEDOUT", command: "CONN" }));
    await expect(approve()).resolves.toMatchObject({ status: "error" });
    expect(mocks.row.status).toBe("sending");
    expect(mocks.events).toContain("delivery_unknown");

    await expect(retryDelivery(request)).resolves.toMatchObject({ status: "error" });
    expect(mocks.sendMail).toHaveBeenCalledTimes(1);
  });

  it("does not claim success when `sent` cannot be recorded", async () => {
    mocks.failing = "sent";
    const result = await approve();
    expect(result.status).toBe("error");
    expect(result.message).toContain("Do not send it again");
    expect(result.message).toContain("wait 5 minutes");
    expect(mocks.row.status).toBe("sending");
  });

  it("sends nothing when the claim to send fails", async () => {
    mocks.failing = "sending";
    await expect(approve()).resolves.toMatchObject({ status: "error" });
    expect(mocks.sendMail).not.toHaveBeenCalled();
    expect(mocks.events).toEqual(["approved", "send_not_started"]);
  });

  it.each([
    ["submit", "draft", "pending_approval", () => submitProposal(request), "submit_refused"],
    [
      "change request",
      "pending_approval",
      "changes_requested",
      () => requestChanges({ ...request, comment: "No" }),
      "request_changes_refused",
    ],
    ["approval", "pending_approval", "approved", () => approve(), "approve_refused"],
    ["email retry", "email_failed", "sending", () => retryDelivery(request), "retry_refused"],
    ["PDF retry", "pdf_failed", "approved", () => retryDelivery(request), "retry_refused"],
    [
      "settling",
      "sending",
      "sent",
      () => resolveDelivery({ ...request, delivered: true }),
      "resolve_refused",
    ],
  ])("logs a %s the database did not accept", async (_name, status, to, action, event) => {
    mocks.row = stored({ status });
    mocks.failing = to;
    await expect(action()).resolves.toMatchObject({ status: "error" });
    expect(mocks.row.status).toBe(status);
    expect(mocks.events).toEqual([event]);
    expect(mocks.sendMail).not.toHaveBeenCalled();
  });

  it.each([
    ["pdf_failed", () => mocks.render.mockRejectedValue(new Error("font"))],
    ["email_failed", () => mocks.verify.mockRejectedValue(smtpError({ code: "EAUTH" }))],
  ])("still logs %s when the status cannot change", async (event, broken) => {
    broken();
    mocks.failing = event;
    await expect(approve()).resolves.toMatchObject({ status: "error" });
    expect(mocks.events.at(-1)).toBe(event);
  });
});

describe("settling an unknown delivery", () => {
  beforeEach(() => {
    mocks.row = stored({ status: "sending" });
  });

  it.each([
    [true, "sent"],
    [false, "email_failed"],
  ])("delivered %s ends as %s", async (delivered, status) => {
    await expect(resolveDelivery({ ...request, delivered })).resolves.toMatchObject({
      status: "ok",
    });
    expect(mocks.row.status).toBe(status);
    expect(mocks.sendMail).not.toHaveBeenCalled();
  });

  it("is refused while the send may still be running", async () => {
    mocks.canResolve.mockResolvedValue(false);
    await expect(
      resolveDelivery({ ...request, delivered: false }),
    ).resolves.toMatchObject({ status: "error" });
    expect(mocks.row.status).toBe("sending");
  });
});

describe("submitting and requesting changes", () => {
  it("lets a salesperson submit a draft", async () => {
    mocks.role = "salesperson";
    mocks.row = stored({ status: "draft" });
    await expect(submitProposal(request)).resolves.toMatchObject({ status: "ok" });
    expect(mocks.row.status).toBe("pending_approval");
  });

  it("refuses to submit with a required field missing", async () => {
    mocks.row = stored({ status: "draft", client_email: null });
    await expect(submitProposal(request)).resolves.toMatchObject({ status: "error" });
    expect(mocks.row.status).toBe("draft");
  });

  it("requires a comment", async () => {
    await expect(
      requestChanges({ ...request, comment: "  " }),
    ).resolves.toMatchObject({ status: "error" });
    expect(mocks.row.status).toBe("pending_approval");
  });
});
