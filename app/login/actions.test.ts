import { beforeEach, describe, expect, it, vi } from "vitest";
import { signIn } from "./actions";

const auth = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
  profile: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth,
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: auth.profile }) }),
    }),
  }),
}));

function form(email: string, password: string) {
  const data = new FormData();
  data.set("email", email);
  data.set("password", password);
  return data;
}
const submit = () => signIn({}, form("ada@example.com", "secret"));

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  auth.signInWithPassword.mockResolvedValue({
    data: { user: { id: "u1" } },
    error: null,
  });
  auth.profile.mockResolvedValue({ data: { id: "u1", role: "salesperson" }, error: null });
});

describe("signIn", () => {
  it("names each invalid field without calling Supabase", async () => {
    const state = await signIn({}, form("nope", ""));
    expect(state.fieldErrors).toEqual({
      email: "Enter a valid email address.",
      password: "Enter your password.",
    });
    expect(state.email).toBe("nope");
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("goes to the proposals on success", async () => {
    await expect(submit()).rejects.toThrow("redirect:/proposals");
  });

  it("reports wrong credentials", async () => {
    auth.signInWithPassword.mockResolvedValue({
      data: {},
      error: { code: "invalid_credentials", status: 400 },
    });
    await expect(submit()).resolves.toMatchObject({
      formError: "Email or password is incorrect.",
    });
  });

  it("does not blame the password when the service fails", async () => {
    auth.signInWithPassword.mockRejectedValue(new Error("fetch failed"));
    const state = await submit();
    expect(state.formError).toContain("not working");
  });

  it("signs out a user with no profile", async () => {
    auth.profile.mockResolvedValue({ data: null, error: null });
    const state = await submit();
    expect(state.formError).toContain("not been given access");
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
  });
});
