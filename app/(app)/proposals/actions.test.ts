import { beforeEach, describe, expect, it, vi } from "vitest";
import { toInput, validateIntake } from "@/lib/intake";
import { generateProposal, saveIntake } from "./actions";

const ID = "11111111-1111-4111-8111-111111111111";
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  getProposal: vi.fn(),
  generate: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  requireUser: async () => ({ id: "session-user", role: "salesperson" }),
}));
vi.mock("@/lib/proposals", () => ({ getProposal: mocks.getProposal }));
vi.mock("@/lib/proposal/generate", () => ({
  generateContent: mocks.generate,
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ rpc: mocks.rpc }),
}));

function stored(overrides = {}) {
  const result = validateIntake(toInput({ client_name: "Ada" }));
  if (!result.ok) throw new Error("bad fixture");
  return { ...result.values, id: ID, status: "draft", version: 3, ...overrides };
}
const save = (input = {}, id: string | null = ID, version = 3) =>
  saveIntake({ id, version, values: toInput(input) });
const called = () => mocks.rpc.mock.calls.map(([name]) => name);

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.getProposal.mockResolvedValue(stored());
  mocks.rpc.mockResolvedValue({ data: { id: ID, version: 4 }, error: null });
});

describe("saveIntake", () => {
  it("creates a draft as the signed-in user", async () => {
    await expect(save({ client_name: "Ada" }, null, 0)).resolves.toMatchObject({
      status: "saved",
      id: ID,
    });
    expect(mocks.rpc).toHaveBeenCalledWith(
      "create_proposal",
      expect.objectContaining({ p_actor_id: "session-user" }),
    );
  });

  it("saves only the changed fields against the loaded version", async () => {
    await expect(
      save({ client_name: "Ada", company_name: "Acme" }),
    ).resolves.toMatchObject({ status: "saved", version: 4 });
    expect(mocks.rpc).toHaveBeenCalledWith("save_proposal", {
      p_actor_id: "session-user",
      p_proposal_id: ID,
      p_expected_version: 3,
      p_change_type: "fields_edit",
      p_fields: { company_name: "Acme" },
    });
  });

  it("writes nothing when nothing changed", async () => {
    await expect(save({ client_name: "Ada " })).resolves.toMatchObject({
      status: "unchanged",
      version: 3,
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("does not call the database with invalid input", async () => {
    await expect(save({ client_email: "no" })).resolves.toMatchObject({
      status: "invalid",
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["a stale version", stored({ version: 5 }), "changed after you opened it"],
    ["a sent proposal", stored({ status: "sent" }), "no longer be edited"],
    ["a failed PDF", stored({ status: "pdf_failed" }), "no longer be edited"],
  ])("refuses and logs %s", async (_name, current, message) => {
    mocks.getProposal.mockResolvedValue(current);
    const result = await save({ client_name: "Bo" });
    expect(result).toMatchObject({
      status: "error",
      message: expect.stringContaining(message),
    });
    expect(called()).toEqual(["log_failure"]);
  });

  it("says not found for a proposal the user cannot see", async () => {
    mocks.getProposal.mockResolvedValue(null);
    await expect(save()).resolves.toMatchObject({ status: "error" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("never reports success when the database refuses", async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: "23514", message: "internal detail" },
    });
    await expect(save({ client_name: "Bo" })).resolves.toEqual({
      status: "error",
      message: "The draft was not saved. Please try again.",
    });
  });

  it("never reports success when the call throws", async () => {
    mocks.rpc.mockRejectedValue(new Error("fetch failed"));
    await expect(save({ client_name: "Bo" })).resolves.toMatchObject({
      status: "error",
    });
  });
});

describe("generateProposal", () => {
  const ready = (overrides = {}) =>
    stored({
      client_email: "ada@example.com",
      company_name: "Acme",
      date_of_call: "2026-03-05",
      salesperson_name: "Sam",
      client_needs_summary: "Needs",
      project_scope: "Scope",
      goals_and_objectives: "Goals",
      recommended_services: "Services",
      ...overrides,
    });
  const content = {
    needs_summary: "Needs",
    goals_phrase: "grow",
    project_scope: "Scope",
    recommended_approach: "For $900",
    deliverables: ["One"],
  };
  const run = () => generateProposal({ id: ID, version: 3 });
  const logged = () => mocks.rpc.mock.calls.at(-1)![1];

  beforeEach(() => {
    mocks.getProposal.mockResolvedValue(ready());
    mocks.generate.mockResolvedValue({
      ok: true,
      content,
      gaps: [],
      model: "served-model",
      requestId: "req_1",
    });
  });

  it("saves the content against the loaded version and logs the request ID", async () => {
    await expect(run()).resolves.toEqual({ status: "generated", version: 4 });
    expect(mocks.rpc).toHaveBeenCalledWith("save_proposal", {
      p_actor_id: "session-user",
      p_proposal_id: ID,
      p_expected_version: 3,
      p_change_type: "generate",
      p_content: content,
      p_gaps: [],
      p_detail: {
        request_id: "req_1",
        model: "served-model",
        unquoted_amounts: ["$900"],
      },
    });
  });

  it("only logs when Claude fails, so content is untouched", async () => {
    mocks.generate.mockResolvedValue({
      ok: false,
      code: "refused",
      message: "Claude declined.",
      requestId: "req_2",
    });
    await expect(run()).resolves.toEqual({
      status: "error",
      message: "Claude declined. Nothing was changed.",
    });
    expect(called()).toEqual(["log_failure"]);
    expect(logged()).toMatchObject({
      p_event: "generate_failed",
      p_detail: { code: "refused", request_id: "req_2" },
    });
  });

  it.each([
    ["missing fields", ready({ project_scope: null })],
    ["a stale version", ready({ version: 5 })],
    ["an approved proposal", ready({ status: "approved" })],
  ])("does not call Claude for %s", async (_name, current) => {
    mocks.getProposal.mockResolvedValue(current);
    await expect(run()).resolves.toMatchObject({ status: "error" });
    expect(mocks.generate).not.toHaveBeenCalled();
    expect(called()).toEqual(["log_failure"]);
  });

  it("reports and logs a result the database will not save", async () => {
    mocks.rpc.mockImplementation(async (name: string) => ({
      data: null,
      error: name === "save_proposal" ? { code: "PT409", message: "stale" } : null,
    }));
    await expect(run()).resolves.toMatchObject({
      status: "error",
      message: expect.stringContaining("changed while it was being generated"),
    });
    expect(logged()).toMatchObject({
      p_event: "generate_failed",
      p_detail: { code: "PT409", request_id: "req_1" },
    });
  });

  it("does not claim an outcome when the save throws", async () => {
    mocks.rpc.mockRejectedValue(new Error("fetch failed"));
    await expect(run()).resolves.toMatchObject({
      status: "error",
      message: expect.stringContaining("Could not confirm"),
    });
  });
});
