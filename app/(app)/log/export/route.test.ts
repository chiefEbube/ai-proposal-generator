import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

type Result = { data: unknown; error: unknown };

const mocks = vi.hoisted(() => ({
  getProposal: vi.fn(),
  rows: vi.fn(),
  names: vi.fn(),
  calls: [] as unknown[][],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({
  requireUser: async () => ({ id: "session-user", role: "salesperson" }),
}));
vi.mock("@/lib/proposals", () => ({ getProposal: mocks.getProposal }));
// Records each filter, then answers when awaited.
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => {
      const query: object = new Proxy(
        {},
        {
          get(_, name: string) {
            if (name === "then") {
              return (resolve: (value: Result) => void) => resolve(mocks.rows());
            }
            return (...args: unknown[]) => {
              mocks.calls.push([name, ...args]);
              return query;
            };
          },
        },
      );
      mocks.calls.push(["from", table]);
      return query;
    },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({ select: () => ({ in: mocks.names }) }),
  }),
}));

const id = "11111111-1111-4111-8111-111111111111";
const row = (n: number) => ({
  id: n,
  proposal_id: id,
  created_at: "2026-12-31T09:00:00Z",
  event: "approved",
  outcome: "success",
  actor_id: "admin-1",
  actor_role: "admin",
  from_status: "pending_approval",
  to_status: "approved",
  detail: { version: 2 },
  proposals: { client_name: "Bola", company_name: "Acme" },
});
const get = (query = "") => GET(new Request(`http://test/log/export?${query}`));
const answer = (...batches: unknown[][]) => {
  for (const data of batches) mocks.rows.mockReturnValueOnce({ data, error: null });
  mocks.rows.mockReturnValue({ data: [], error: null });
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.calls.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.getProposal.mockResolvedValue({ id });
  mocks.names.mockResolvedValue({
    data: [{ id: "admin-1", full_name: "Ada Admin" }],
    error: null,
  });
});

describe("log export", () => {
  it("returns every batch as an uncached CSV attachment", async () => {
    answer([row(2)], [row(1)]);
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("Content-Disposition")).toMatch(
      /^attachment; filename="proposal-log-\d{4}-\d\d-\d\d\.csv"$/,
    );
    const lines = (await response.text()).trim().split("\r\n");
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain('"Ada Admin","Admin"');
    expect(mocks.calls).toContainEqual(["lt", "id", 2]);
  });

  it("applies the filters and ignores the page position", async () => {
    answer([row(1)]);
    await get("q=acme&status=sent&event=approved&outcome=success&from=2026-12-01&to=2026-12-31&before=9");
    expect(mocks.calls).toEqual(
      expect.arrayContaining([
        ["eq", "proposals.status", "sent"],
        ["eq", "event", "approved"],
        ["eq", "outcome", "success"],
        ["or", 'client_name.ilike."*acme*",company_name.ilike."*acme*"', { referencedTable: "proposals" }],
        ["gte", "created_at", "2026-12-01T00:00:00Z"],
        ["lt", "created_at", "2027-01-01T00:00:00.000Z"],
      ]),
    );
    expect(mocks.calls).not.toContainEqual(["lt", "id", 9]);
  });

  it("writes one proposal's history oldest first", async () => {
    answer([row(1)]);
    expect((await get(`proposal=${id}`)).status).toBe(200);
    expect(mocks.calls).toContainEqual(["order", "id", { ascending: true }]);
    expect(mocks.calls).toContainEqual(["eq", "proposal_id", id]);
  });

  it("refuses a proposal the user cannot see", async () => {
    mocks.getProposal.mockResolvedValue(null);
    expect((await get(`proposal=${id}`)).status).toBe(404);
    expect(mocks.rows).not.toHaveBeenCalled();
  });

  it("refuses a bad filter without reading anything", async () => {
    expect((await get("from=nonsense")).status).toBe(400);
    expect(mocks.rows).not.toHaveBeenCalled();
  });

  it("makes no file rather than a cut-short one", async () => {
    mocks.rows.mockReturnValue({
      data: Array.from({ length: 500 }, (_, n) => row(n + 1)),
      error: null,
    });
    const response = await get();
    expect(response.status).toBe(422);
    expect(response.headers.get("Content-Disposition")).toBeNull();
  });

  it.each(["rows", "names"] as const)(
    "makes no file when reading the %s fails",
    async (what) => {
      answer([row(1)]);
      const failure = { data: null, error: { code: "XX", message: "down" } };
      if (what === "rows") mocks.rows.mockReset().mockReturnValue(failure);
      else mocks.names.mockResolvedValue(failure);
      const response = await get();
      expect(response.status).toBe(500);
      expect(response.headers.get("Content-Disposition")).toBeNull();
    },
  );
});
