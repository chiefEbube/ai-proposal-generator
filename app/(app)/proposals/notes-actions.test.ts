import { beforeEach, describe, expect, it, vi } from "vitest";
import { intakeFields } from "@/lib/intake";
import { createFromNotes } from "./notes-actions";

const ID = "11111111-1111-4111-8111-111111111111";
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  extract: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  requireUser: async () => ({ id: "session-user", fullName: "Sam Seller" }),
}));
vi.mock("@/lib/proposal/generate", () => ({ extractIntake: mocks.extract }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: mocks.rpc,
    storage: { from: () => ({ upload: mocks.upload, remove: mocks.remove }) },
  }),
}));

const notes = "Spoke to Ada at Acme. Their budget is ₦2,000,000.";
const nothing = Object.fromEntries(intakeFields.map(({ key }) => [key, null]));

function form(input: { text?: string; file?: File }) {
  const data = new FormData();
  if (input.text !== undefined) data.set("text", input.text);
  if (input.file) data.set("file", input.file);
  return data;
}
const textFile = (name = "call.txt", content = notes) =>
  new File([content], name, { type: "text/plain" });
const saved = () =>
  mocks.rpc.mock.calls.find(([name]) => name === "create_proposal_from_notes")?.[1];

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.upload.mockResolvedValue({ error: null });
  mocks.remove.mockResolvedValue({ error: null });
  mocks.rpc.mockResolvedValue({ data: { id: ID }, error: null });
  mocks.extract.mockResolvedValue({
    ok: true,
    requestId: "req_1",
    data: { ...nothing, company_name: { value: "Acme", passage: "Ada at Acme" } },
  });
});

describe("createFromNotes", () => {
  it("keeps pasted notes and suggestions beside an otherwise empty draft", async () => {
    await expect(createFromNotes(form({ text: notes }))).resolves.toEqual({
      status: "created",
      id: ID,
    });
    expect(saved()).toMatchObject({
      p_actor_id: "session-user",
      p_fields: { salesperson_name: "Sam Seller" },
      p_kind: "pasted",
      p_extracted_text: notes,
      p_storage_path: null,
      p_suggestions: { company_name: { value: "Acme", passage: "Ada at Acme" } },
    });
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("stores the file and its text", async () => {
    await createFromNotes(form({ file: textFile("Call Notes.TXT") }));
    const [path] = mocks.upload.mock.calls[0];
    expect(path).toMatch(/^sources\/[\w-]+\.txt$/);
    expect(saved()).toMatchObject({
      p_kind: "file",
      p_file_name: "Call Notes.TXT",
      p_storage_path: path,
      p_extracted_text: notes,
    });
  });

  it.each([
    ["nothing", {}, "Paste some notes"],
    ["both", { text: "a", file: textFile() }, "not both"],
    ["another type", { file: textFile("a.exe") }, ".docx file"],
    ["an empty file", { file: textFile("a.txt", "") }, "empty"],
    ["blank notes in a file", { file: textFile("a.txt", " \n ") }, "No text"],
    ["a large file", { file: textFile("a.txt", "a".repeat(4_194_305)) }, "4 MB"],
    ["long notes", { text: "a".repeat(100_001) }, "longer than"],
  ])("rejects %s before calling anything", async (_name, input, text) => {
    await expect(createFromNotes(form(input))).resolves.toMatchObject({
      status: "error",
      message: expect.stringContaining(text),
    });
    expect(mocks.extract).not.toHaveBeenCalled();
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("keeps the notes and logs the failure when the pre-fill fails", async () => {
    mocks.extract.mockResolvedValue({
      ok: false,
      code: "refused",
      message: "Claude declined to write this.",
      requestId: "req_2",
    });
    await expect(createFromNotes(form({ text: notes }))).resolves.toMatchObject({
      status: "created",
    });
    expect(saved()).toMatchObject({ p_suggestions: null });
    expect(mocks.rpc).toHaveBeenCalledWith(
      "log_failure",
      expect.objectContaining({
        p_proposal_id: ID,
        p_event: "extract_failed",
        p_detail: expect.objectContaining({ request_id: "req_2" }),
      }),
    );
  });

  it("creates nothing when the file cannot be stored", async () => {
    mocks.upload.mockResolvedValue({ error: { message: "no bucket" } });
    await expect(
      createFromNotes(form({ file: textFile() })),
    ).resolves.toMatchObject({ status: "error" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("removes the file when the database refuses", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "23514", message: "x" } });
    await expect(
      createFromNotes(form({ file: textFile() })),
    ).resolves.toMatchObject({ status: "error" });
    expect(mocks.remove).toHaveBeenCalledWith([mocks.upload.mock.calls[0][0]]);
  });

  it("keeps the file and does not claim success when the save throws", async () => {
    mocks.rpc.mockRejectedValue(new Error("fetch failed"));
    await expect(
      createFromNotes(form({ file: textFile() })),
    ).resolves.toMatchObject({
      status: "error",
      message: expect.stringContaining("Could not confirm"),
    });
    expect(mocks.remove).not.toHaveBeenCalled();
  });
});
