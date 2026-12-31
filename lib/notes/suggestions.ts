// What Prompt A may return, and the checks code makes before showing it.
import { z } from "zod";
import {
  intakeFields,
  intakeSchema,
  type IntakeInput,
  type IntakeKey,
} from "@/lib/intake";

const suggestion = z.object({ value: z.string(), passage: z.string() });

/** The structured output: every field, null when the notes do not state it. */
export const extractionSchema = z.object(
  Object.fromEntries(
    intakeFields.map(({ key }) => [key, suggestion.nullable()]),
  ) as Record<IntakeKey, z.ZodNullable<typeof suggestion>>,
);

export type Extraction = z.infer<typeof extractionSchema>;
export type Suggestion = z.infer<typeof suggestion>;
export type Suggestions = Partial<Record<IntakeKey, Suggestion>>;

// Line breaks and spacing differ between a file and a quotation of it.
const squash = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();

/**
 * Keeps a value only if the form would accept it and its passage really is in
 * the notes. A price must also appear in the notes exactly as given.
 */
export function usableSuggestions(
  extraction: Extraction,
  source: string,
): Suggestions {
  const material = squash(source);
  const kept: Suggestions = {};
  for (const { key } of intakeFields) {
    const found = extraction[key];
    if (!found) continue;
    const value = intakeSchema.shape[key].safeParse(found.value);
    const passage = squash(found.passage);
    if (!value.success || !value.data) continue;
    if (!passage || !material.includes(passage)) continue;
    if (key === "estimated_pricing" && !material.includes(squash(value.data))) {
      continue;
    }
    kept[key] = { value: value.data, passage: found.passage.trim() };
  }
  return kept;
}

/** Stored suggestions, checked again. Null when the pre-fill failed. */
export function readSuggestions(stored: unknown): Suggestions | null {
  const parsed = z.partialRecord(z.string(), suggestion).safeParse(stored);
  if (!parsed.success) return null;
  return Object.fromEntries(
    intakeFields.flatMap(({ key }) =>
      parsed.data[key] ? [[key, parsed.data[key]]] : [],
    ),
  );
}

/** Fills empty fields only: nothing already there is overwritten. */
export function prefill(
  values: IntakeInput,
  suggestions: Suggestions,
): IntakeInput {
  const filled = { ...values };
  for (const { key } of intakeFields) {
    const found = suggestions[key];
    if (found && !filled[key]) filled[key] = found.value;
  }
  return filled;
}
