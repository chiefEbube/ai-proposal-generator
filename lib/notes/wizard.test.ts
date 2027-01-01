import { describe, expect, it } from "vitest";
import { moveWizard, notesButtonLabel, notesInputState, validateNotesFile } from "./wizard";

function file(name: string, size: number) {
  return { name, size } as File;
}

describe("notes wizard behavior", () => {
  it("validates supported type, maximum size, and empty files", () => {
    expect(validateNotesFile(file("meeting.PDF", 20))).toBeUndefined();
    expect(validateNotesFile(file("meeting.exe", 20))).toContain("format is not supported");
    expect(validateNotesFile(file("meeting.txt", 4 * 1024 * 1024 + 1))).toContain("4 MB");
    expect(validateNotesFile(file("meeting.md", 0))).toContain("empty");
  });

  it("uses one notes input at a time and chooses the matching primary label", () => {
    expect(notesButtonLabel("  ", null)).toBe("Skip notes");
    expect(notesButtonLabel("Notes", null)).toBe("Next");
    expect(notesButtonLabel("", file("meeting.txt", 1))).toBe("Next");
  });

  it("disables uploads while notes are typed and disables typing while a file is selected", () => {
    expect(notesInputState("Pasted notes", null)).toMatchObject({
      uploadDisabled: true,
      uploadHint: "Clear the notes to upload a file.",
      textareaReadOnly: false,
    });
    expect(notesInputState("", file("meeting.pdf", 1))).toMatchObject({
      uploadDisabled: false,
      textareaReadOnly: true,
      textareaHint: "Remove the uploaded file to paste notes.",
    });
  });

  it("moves forward to details and back to notes", () => {
    const details = moveWizard("notes", "next");
    expect(details).toBe("details");
    expect(moveWizard(details, "previous")).toBe("notes");
  });
});
