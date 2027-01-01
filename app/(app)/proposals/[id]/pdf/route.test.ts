import { beforeEach, describe, expect, it, vi } from "vitest";
import { toInput, validateIntake } from "@/lib/intake";
import { GET } from "./route";

const mocks = vi.hoisted(() => ({ getProposal: vi.fn(), render: vi.fn() }));

vi.mock("@/lib/auth", () => ({
  requireUser: async () => ({ id: "session-user", role: "salesperson" }),
}));
vi.mock("@/lib/proposals", () => ({ getProposal: mocks.getProposal }));
vi.mock("@/lib/pdf/proposal-pdf", () => ({
  renderProposalPdf: mocks.render,
  UnsupportedCharactersError: class extends Error {},
}));

const content = {
  needs_summary: "Needs",
  goals_phrase: "grow",
  project_scope: "Scope",
  recommended_approach: "Approach",
  deliverables: ["One"],
};
function stored(overrides = {}) {
  const result = validateIntake(toInput({ company_name: "Ọjà (Lagos)" }));
  if (!result.ok) throw new Error("bad fixture");
  const row = { id: "3f9a2c10-0000-4000-8000-000000000000", version: 1 };
  return { ...result.values, ...row, status: "draft", content, ...overrides };
}
const get = () =>
  GET(new Request("http://test/"), { params: Promise.resolve({ id: "p1" }) });

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.getProposal.mockResolvedValue(stored());
  mocks.render.mockResolvedValue(Buffer.from("%PDF-test"));
});

describe("PDF preview", () => {
  it.each(["draft", "pending_approval", "changes_requested"])(
    "returns an uncached PDF for a %s proposal",
    async (status) => {
      mocks.getProposal.mockResolvedValue(stored({ status }));
      const response = await get();
      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Type")).toBe("application/pdf");
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
      expect(response.headers.get("Content-Disposition")).toBe(
        `inline; filename="Proposal for _j_ _Lagos_.pdf"; filename*=UTF-8''Proposal%20for%20%E1%BB%8Cj%C3%A0%20%28Lagos%29.pdf`,
      );
      expect(await response.text()).toBe("%PDF-test");
    },
  );

  it.each([
    ["a proposal the user cannot see", null, 404],
    ["a sent proposal", stored({ status: "sent" }), 409],
    ["a proposal not yet generated", stored({ content: null }), 409],
    ["unreadable content", stored({ content: {} }), 422],
  ])("refuses %s", async (_name, proposal, status) => {
    mocks.getProposal.mockResolvedValue(proposal);
    const response = await get();
    expect(response.status).toBe(status);
    expect(mocks.render).not.toHaveBeenCalled();
  });

  it("reports unsupported characters", async () => {
    const { UnsupportedCharactersError } = await import("@/lib/pdf/proposal-pdf");
    mocks.render.mockRejectedValue(
      new (UnsupportedCharactersError as unknown as typeof Error)("Cannot: 🎉"),
    );
    const response = await get();
    expect(response.status).toBe(422);
    expect(await response.text()).toContain("🎉");
  });

  it("reports and logs a failed render", async () => {
    mocks.render.mockRejectedValue(new Error("font missing"));
    const response = await get();
    expect(response.status).toBe(500);
    expect(response.headers.get("Content-Type")).toContain("text/plain");
    expect(console.error).toHaveBeenCalled();
  });
});
