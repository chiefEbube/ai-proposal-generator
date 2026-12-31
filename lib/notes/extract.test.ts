// The real PDF and Word readers run on small files.
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { extractFile } from "./extract";

vi.mock("server-only", () => ({}));

const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`fixtures/${name}`, import.meta.url)));
const bytes = (text: string) => new TextEncoder().encode(text);

describe("extractFile", () => {
  it.each(["notes.pdf", "notes.docx"])("reads %s", async (name) => {
    await expect(extractFile(name, fixture(name))).resolves.toEqual({
      ok: true,
      text: "Purple crates in the warehouse",
    });
  });

  it.each(["call.txt", "call.MD"])("reads %s", async (name) => {
    await expect(extractFile(name, bytes("\uFEFFLine\r\ntwo ₦ "))).resolves.toEqual({
      ok: true,
      text: "Line\ntwo ₦",
    });
  });

  it("reads UTF-16 text", async () => {
    const utf16 = new Uint8Array([0xff, 0xfe, 0x48, 0, 0x69, 0]);
    await expect(extractFile("a.txt", utf16)).resolves.toEqual({
      ok: true,
      text: "Hi",
    });
  });

  it.each([
    ["a PDF with no text", "a.pdf", fixture("blank.pdf"), "scan"],
    ["a damaged PDF", "a.pdf", bytes("%PDF-1.4 nonsense"), "could not be read"],
    ["a renamed PDF", "a.pdf", bytes("hello"), "could not be read"],
    ["a damaged document", "a.docx", bytes("PK nonsense"), "could not be read"],
    ["a renamed document", "a.docx", bytes("hello"), "could not be read"],
    ["bytes that are not UTF-8", "a.txt", new Uint8Array([0xc3, 0x28]), "UTF-8"],
    ["a binary file", "a.txt", new Uint8Array([1, 0, 2]), "not a text file"],
    ["another type", "a.rtf", bytes("x"), "Choose a"],
    ["an empty file", "a.txt", new Uint8Array(), "empty"],
    ["a large file", "a.txt", new Uint8Array(4 * 1024 * 1024 + 1), "4 MB"],
  ])("rejects %s", async (_name, name, content, message) => {
    await expect(extractFile(name, content)).resolves.toMatchObject({
      ok: false,
      message: expect.stringContaining(message),
    });
  });
});
