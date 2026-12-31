import { beforeEach, describe, expect, it, vi } from "vitest";
import { toInput, validateIntake } from "@/lib/intake";
import {
  generateProposal,
  regenerateProposalSection,
  saveIntake,
  saveSection,
} from "./actions";

const ID = "11111111-1111-4111-8111-111111111111";
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  getProposal: vi.fn(),
  getSource: vi.fn(),
  generate: vi.fn(),
  regenerate: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  requireUser: async () => ({ id: "session-user", role: "salesperson" }),
}));
vi.mock("@/lib/proposals", () => ({
  getProposal: mocks.getProposal,
  getSource: mocks.getSource,
}));
vi.mock("@/lib/proposal/generate", () => ({
  generateContent: mocks.generate,
  regenerateSection: mocks.regenerate,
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

describe("changing one section", () => {
  const content = {
    needs_summary: "Needs  ",
    goals_phrase: "grow",
    project_scope: "Scope",
    recommended_approach: "Approach",
    deliverables: ["One", "Two"],
  };
  const gaps = [
    { section: "Introduction", question: "Q1" },
    { section: "Project Scope", question: "Q2" },
    { section: "Recommended Approach", question: "Q3" },
    { section: "Deliverables", question: "Q4" },
  ];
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
      content,
      gaps,
      ...overrides,
    });
  const regenerate = (section = "deliverables") =>
    regenerateProposalSection({ id: ID, version: 3, section, instruction: "" });
  const edit = (values: Record<string, string>, section = "deliverables") =>
    saveSection({ id: ID, version: 3, section, values });
  const saved = () =>
    mocks.rpc.mock.calls.find(([name]) => name === "save_proposal")![1];
  // Claude returns every key, to show that only the target one is used.
  const everything = {
    needs_summary: "New needs",
    goals_phrase: "new goals",
    project_scope: "New scope",
    recommended_approach: "New approach",
    deliverables: ["New"],
  };

  beforeEach(() => {
    mocks.getProposal.mockResolvedValue(ready());
    mocks.regenerate.mockResolvedValue({
      ok: true,
      patch: everything,
      questions: ["Fresh"],
      model: "served-model",
      requestId: "req_1",
    });
  });

  it.each([
    ["introduction", "Introduction", ["needs_summary", "goals_phrase"]],
    ["project_scope", "Project Scope", ["project_scope"]],
    ["recommended_approach", "Recommended Approach", ["recommended_approach"]],
    ["deliverables", "Deliverables", ["deliverables"]],
  ])("regenerating %s leaves the rest identical", async (section, label, keys) => {
    await expect(regenerate(section)).resolves.toEqual({
      status: "regenerated",
      version: 4,
    });
    const sent = saved();
    for (const key of Object.keys(content) as (keyof typeof content)[]) {
      expect(sent.p_content[key]).toEqual(
        keys.includes(key) ? everything[key] : content[key],
      );
    }
    expect(Object.keys(sent.p_content)).toEqual(Object.keys(content));
    expect(sent.p_gaps).toEqual([
      ...gaps.filter((gap) => gap.section !== label),
      { section: label, question: "Fresh" },
    ]);
    expect(sent).toMatchObject({
      p_expected_version: 3,
      p_change_type: "regenerate",
      p_section: section,
      p_detail: { request_id: "req_1" },
    });
  });

  it.each([
    ["a stale version", ready({ version: 5 })],
    ["an approved proposal", ready({ status: "approved" })],
    ["no content", ready({ content: null })],
    ["missing fields", ready({ project_scope: null })],
  ])("does not call Claude for %s", async (_name, current) => {
    mocks.getProposal.mockResolvedValue(current);
    await expect(regenerate()).resolves.toMatchObject({ status: "error" });
    expect(mocks.regenerate).not.toHaveBeenCalled();
    expect(called()).toEqual(["log_failure"]);
  });

  it("only logs when Claude fails", async () => {
    mocks.regenerate.mockResolvedValue({
      ok: false,
      code: "refused",
      message: "Claude declined.",
      requestId: "req_2",
    });
    await expect(regenerate()).resolves.toEqual({
      status: "error",
      message: "Claude declined. Nothing was changed.",
    });
    expect(called()).toEqual(["log_failure"]);
  });

  it("discards the result when the proposal changed meanwhile", async () => {
    mocks.rpc.mockImplementation(async (name: string) => ({
      data: null,
      error: name === "save_proposal" ? { code: "PT409", message: "stale" } : null,
    }));
    await expect(regenerate()).resolves.toMatchObject({
      status: "error",
      message: expect.stringContaining("discarded"),
    });
  });

  it("saves a hand edit of one section and clears its gaps", async () => {
    await expect(edit({ deliverables: "A\r\n\n B " })).resolves.toEqual({
      status: "saved",
      version: 4,
    });
    expect(saved()).toMatchObject({
      p_change_type: "manual_edit",
      p_section: "deliverables",
      p_content: { ...content, deliverables: ["A", "B"] },
      p_gaps: gaps.slice(0, 3),
    });
  });

  it("keeps the gaps while the text still needs confirming", async () => {
    await edit({ deliverables: "A [To be confirmed]" });
    expect(saved().p_gaps).toEqual(gaps);
  });

  it("writes nothing for an unchanged edit", async () => {
    await expect(edit({ deliverables: "One\nTwo\n" })).resolves.toEqual({
      status: "unchanged",
      version: 3,
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects empty text and unknown sections", async () => {
    await expect(edit({ deliverables: " \n " })).resolves.toMatchObject({
      status: "invalid",
    });
    await expect(edit({}, "pricing")).resolves.toMatchObject({ status: "error" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["a stale version", ready({ version: 5 }), "changed after you opened it"],
    ["a sent proposal", ready({ status: "sent" }), "no longer be edited"],
  ])("refuses a hand edit of %s", async (_name, current, message) => {
    mocks.getProposal.mockResolvedValue(current);
    await expect(edit({ deliverables: "A" })).resolves.toMatchObject({
      status: "error",
      message: expect.stringContaining(message),
    });
    expect(called()).toEqual(["log_failure"]);
  });

  it("does not claim an outcome when the save throws", async () => {
    mocks.rpc.mockRejectedValue(new Error("fetch failed"));
    await expect(edit({ deliverables: "A" })).resolves.toMatchObject({
      status: "error",
      message: expect.stringContaining("Could not confirm"),
    });
  });
});

describe("generation with meeting notes", () => {
  const complete = () =>
    stored({
      client_email: "ada@example.com",
      company_name: "Acme",
      date_of_call: "2026-12-01",
      salesperson_name: "Sam",
      client_needs_summary: "n",
      project_scope: "s",
      goals_and_objectives: "g",
      recommended_services: "r",
    });

  it("passes the notes to Claude", async () => {
    mocks.getProposal.mockResolvedValue(complete());
    mocks.getSource.mockResolvedValue({ text: "purple crates" });
    mocks.generate.mockResolvedValue({
      ok: false,
      code: "x",
      message: "No.",
      requestId: null,
    });
    await generateProposal({ id: ID, version: 3 });
    expect(mocks.generate).toHaveBeenCalledWith(expect.anything(), "purple crates");
  });

  it("does not generate when the notes cannot be read", async () => {
    mocks.getProposal.mockResolvedValue(complete());
    mocks.getSource.mockRejectedValue(new Error("Reading the notes failed"));
    await expect(generateProposal({ id: ID, version: 3 })).resolves.toMatchObject({
      status: "error",
    });
    expect(mocks.generate).not.toHaveBeenCalled();
  });
});
