import { describe, expect, it } from "vitest";
import {
  changedFields,
  intakeFields,
  missingForGeneration,
  toInput,
  validateIntake,
} from "./intake";

const values = (input = {}) => {
  const result = validateIntake(toInput(input));
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.values;
};

describe("validateIntake", () => {
  it("accepts an empty or partial draft", () => {
    expect(values()).toMatchObject({ client_name: null, date_of_call: null });
    expect(values({ company_name: " Acme " }).company_name).toBe("Acme");
  });

  it("names each malformed field", () => {
    const result = validateIntake(
      toInput({
        client_email: "ada@",
        date_of_call: "2026-02-30",
        client_name: "x".repeat(201),
      }),
    );
    expect(result).toEqual({
      ok: false,
      errors: {
        client_name: "Keep this under 200 characters.",
        client_email: "Enter a valid email address.",
        date_of_call: "Enter a valid date.",
      },
    });
  });

  it("refuses unknown and non-text fields", () => {
    expect(validateIntake({ ...toInput({}), status: "sent" }).ok).toBe(false);
    expect(validateIntake({ ...toInput({}), client_name: 1 }).ok).toBe(false);
  });

  it("normalises line breaks", () => {
    expect(values({ project_scope: "a\r\nb\0" }).project_scope).toBe("a\nb");
  });
});

describe("missingForGeneration", () => {
  it("names the nine required fields, not timeline or pricing", () => {
    const labels = missingForGeneration(toInput({})).map((f) => f.label);
    expect(labels).toHaveLength(9);
    expect(labels).not.toContain("Proposed timeline");
    expect(labels).not.toContain("Estimated pricing");
  });

  it("is empty when they are filled, and counts spaces as empty", () => {
    const full = toInput(
      Object.fromEntries(intakeFields.map((f) => [f.key, "x"])),
    );
    expect(missingForGeneration(full)).toEqual([]);
    expect(
      missingForGeneration({ ...full, company_name: "  " }).map((f) => f.key),
    ).toEqual(["company_name"]);
  });
});

describe("changedFields", () => {
  it("returns only what differs, including cleared fields", () => {
    const before = values({ client_name: "Ada", company_name: "Acme" });
    const after = values({ client_name: "Ada", project_scope: "Site" });
    expect(changedFields(before, after)).toEqual({
      company_name: null,
      project_scope: "Site",
    });
    expect(changedFields(before, before)).toEqual({});
  });
});
