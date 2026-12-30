// The 11 intake fields and their rules. Used by the browser and the server.
import { z } from "zod";

type Kind = "text" | "email" | "date" | "multiline";

type IntakeField = {
  key: string;
  label: string;
  kind: Kind;
  max: number;
  /** Required to generate (PLAN.md section 7). Drafts may leave any field empty. */
  required: boolean;
  hint?: string;
};

export const intakeFields = [
  { key: "client_name", label: "Client name", kind: "text", max: 200, required: true, hint: "Your contact at the client." },
  { key: "client_email", label: "Client email", kind: "email", max: 254, required: true, hint: "The proposal is sent to this address." },
  { key: "company_name", label: "Company name", kind: "text", max: 200, required: true },
  { key: "date_of_call", label: "Date of call", kind: "date", max: 10, required: true },
  { key: "salesperson_name", label: "Salesperson name", kind: "text", max: 200, required: true },
  { key: "client_needs_summary", label: "Summary of the client's needs", kind: "multiline", max: 5000, required: true, hint: "The problem the client wants to solve." },
  { key: "project_scope", label: "Project scope", kind: "multiline", max: 5000, required: true, hint: "What the client wants built or delivered." },
  { key: "goals_and_objectives", label: "Goals and objectives", kind: "multiline", max: 5000, required: true, hint: "The outcomes the client wants." },
  { key: "recommended_services", label: "Recommended services or deliverables", kind: "multiline", max: 5000, required: true },
  { key: "proposed_timeline", label: "Proposed timeline", kind: "multiline", max: 1000, required: false, hint: "Optional. Left empty, the proposal says [To be confirmed]." },
  { key: "estimated_pricing", label: "Estimated pricing", kind: "multiline", max: 1000, required: false, hint: "Optional. Left empty, the proposal says [To be confirmed]." },
] as const satisfies readonly IntakeField[];

export type IntakeKey = (typeof intakeFields)[number]["key"];
/** What the form holds. */
export type IntakeInput = Record<IntakeKey, string>;
/** What is stored: an empty field is null. */
export type IntakeValues = Record<IntakeKey, string | null>;
export type IntakeErrors = Partial<Record<IntakeKey, string>>;

// Browsers submit CRLF line breaks, and Postgres rejects NUL characters.
const normalise = (value: string) =>
  value.replace(/\r\n?/g, "\n").replaceAll("\0", "").trim();

function fieldSchema({ kind, max }: IntakeField) {
  return z
    .string()
    .transform(normalise)
    .superRefine((value, context) => {
      const fail = (message: string) =>
        context.addIssue({ code: "custom", message });
      if (!value) return;
      if (kind === "email" && !z.email().safeParse(value).success) {
        fail("Enter a valid email address.");
      } else if (kind === "date" && !z.iso.date().safeParse(value).success) {
        fail("Enter a valid date.");
      } else if (value.length > max) {
        fail(`Keep this under ${max} characters.`);
      }
    })
    .transform((value) => value || null);
}

export const intakeSchema = z.strictObject(
  Object.fromEntries(
    intakeFields.map((field) => [field.key, fieldSchema(field)]),
  ) as Record<IntakeKey, ReturnType<typeof fieldSchema>>,
);

export function validateIntake(
  input: unknown,
): { ok: true; values: IntakeValues } | { ok: false; errors: IntakeErrors } {
  const result = intakeSchema.safeParse(input);
  if (result.success) return { ok: true, values: result.data as IntakeValues };
  const errors: IntakeErrors = {};
  for (const issue of result.error.issues) {
    errors[issue.path[0] as IntakeKey] ??= issue.message;
  }
  return { ok: false, errors };
}

/** The required fields still empty, in form order. */
export function missingForGeneration(values: IntakeInput | IntakeValues) {
  return intakeFields.filter(
    (field) => field.required && !normalise(values[field.key] ?? ""),
  );
}

export function toInput(
  values: Partial<Record<IntakeKey, string | null>>,
): IntakeInput {
  return Object.fromEntries(
    intakeFields.map(({ key }) => [key, values[key] ?? ""]),
  ) as IntakeInput;
}

/** Only the fields whose stored value would differ. */
export function changedFields(
  current: IntakeValues,
  next: IntakeValues,
): Partial<IntakeValues> {
  const changed: Partial<IntakeValues> = {};
  for (const { key } of intakeFields) {
    if (normalise(current[key] ?? "") !== (next[key] ?? "")) {
      changed[key] = next[key];
    }
  }
  return changed;
}
