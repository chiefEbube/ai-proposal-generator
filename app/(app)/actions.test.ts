import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveTheme } from "./actions";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  update: vi.fn(),
  eq: vi.fn(),
  result: vi.fn(),
  revalidate: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("@/lib/auth", () => ({
  requireUser: async () => ({ id: "session-user" }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from: mocks.from }),
}));

const failed = { error: "The theme was not saved. Please try again." };

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.from.mockReturnValue({ update: mocks.update });
  mocks.update.mockReturnValue({ eq: mocks.eq });
  mocks.eq.mockReturnValue({ select: () => ({ maybeSingle: mocks.result }) });
  mocks.result.mockResolvedValue({ data: { theme: "dark" }, error: null });
});

describe("saveTheme", () => {
  it("saves the theme on the signed-in user's own profile", async () => {
    await expect(saveTheme("dark")).resolves.toEqual({});
    expect(mocks.from).toHaveBeenCalledWith("profiles");
    expect(mocks.update).toHaveBeenCalledWith({ theme: "dark" });
    expect(mocks.eq).toHaveBeenCalledWith("id", "session-user");
    expect(mocks.revalidate).toHaveBeenCalled();
  });

  it("refuses any other value without writing", async () => {
    await expect(saveTheme("purple")).resolves.toEqual(failed);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it.each([
    ["a database error", { data: null, error: { code: "42703" } }],
    ["no row updated", { data: null, error: null }],
  ])("reports failure on %s", async (_, result) => {
    mocks.result.mockResolvedValue(result);
    await expect(saveTheme("dark")).resolves.toEqual(failed);
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });

  it("reports failure when the request throws", async () => {
    mocks.result.mockRejectedValue(new Error("offline"));
    await expect(saveTheme("light")).resolves.toEqual(failed);
  });
});
