import { FILE_TYPES, MAX_FILE_BYTES } from "@/lib/notes/limits";

export type WizardStep = "notes" | "details";

export function notesButtonLabel(text: string, file: File | null) {
  return text.trim() || file ? "Next" : "Skip notes";
}

export function notesInputState(text: string, file: File | null) {
  const hasText = Boolean(text.trim());
  return {
    textareaReadOnly: Boolean(file),
    uploadDisabled: hasText,
    textareaHint: file ? "Remove the uploaded file to paste notes." : "Paste notes or upload a file, never both.",
    uploadHint: hasText ? "Clear the notes to upload a file." : ".txt, .md, .pdf and .docx, up to 4 MB.",
  };
}

export function validateNotesFile(file: File): string | undefined {
  if (!FILE_TYPES.some((type) => file.name.toLowerCase().endsWith(type))) {
    return `This file format is not supported. Use ${FILE_TYPES.join(", ")}.`;
  }
  if (file.size > MAX_FILE_BYTES) return "The file is larger than 4 MB.";
  if (file.size === 0) return "The file is empty.";
  return undefined;
}

export function moveWizard(step: WizardStep, direction: "next" | "previous"): WizardStep {
  if (direction === "next") return "details";
  return step === "details" ? "notes" : "notes";
}
