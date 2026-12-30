import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireAdmin, requireUser } from "./auth";

const state = vi.hoisted(() => ({
  claims: null as { sub: string } | null,
  profile: null as { full_name: string; role: string } | null,
  error: null as { code: string; message: string } | null,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
  notFound: () => {
    throw new Error("not-found");
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getClaims: async () => ({
        data: state.claims && { claims: state.claims },
      }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: state.profile,
            error: state.error,
          }),
        }),
      }),
    }),
  }),
}));

beforeEach(() => {
  state.claims = { sub: "u1" };
  state.profile = { full_name: "Ada", role: "salesperson" };
  state.error = null;
});

describe("requireUser", () => {
  it("returns the name and role from the database", async () => {
    await expect(requireUser()).resolves.toEqual({
      id: "u1",
      fullName: "Ada",
      role: "salesperson",
    });
  });

  it("sends a signed-out visitor to sign in", async () => {
    state.claims = null;
    await expect(requireUser()).rejects.toThrow("redirect:/login");
  });

  it("refuses a signed-in user with no profile", async () => {
    state.profile = null;
    await expect(requireUser()).rejects.toThrow("redirect:/no-access");
  });

  it("throws when the profile cannot be read", async () => {
    state.error = { code: "XX000", message: "down" };
    await expect(requireUser()).rejects.toThrow("Reading the profile failed");
  });
});

describe("requireAdmin", () => {
  it("hides admin pages from a salesperson", async () => {
    await expect(requireAdmin()).rejects.toThrow("not-found");
  });

  it("allows an admin", async () => {
    state.profile = { full_name: "Bo", role: "admin" };
    await expect(requireAdmin()).resolves.toMatchObject({ role: "admin" });
  });
});
