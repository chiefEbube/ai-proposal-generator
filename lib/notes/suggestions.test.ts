import { describe, expect, it } from "vitest";
import { intakeFields, toInput } from "@/lib/intake";
import {
  prefill,
  readSuggestions,
  usableSuggestions,
  type Extraction,
} from "./suggestions";

const source = `Call with Ada Obi (ada@acme.test) on 3 December 2026.
Their budget is about ₦2,000,000. We quoted ₦1,500,000 for
the build.`;

const extraction = (found: Partial<Extraction>): Extraction => ({
  ...(Object.fromEntries(
    intakeFields.map(({ key }) => [key, null]),
  ) as Extraction),
  ...found,
});

describe("usableSuggestions", () => {
  it("keeps values whose passage is in the notes, despite line breaks", () => {
    const found = {
      client_name: { value: "Ada Obi", passage: "Call with  Ada Obi" },
      estimated_pricing: {
        value: "₦1,500,000",
        passage: "We quoted ₦1,500,000 for the build.",
      },
    };
    expect(Object.keys(usableSuggestions(extraction(found), source))).toEqual([
      "client_name",
      "estimated_pricing",
    ]);
  });

  it.each([
    ["an invented passage", "client_name", "Ada Obi", "Ada is the client"],
    ["an empty passage", "client_name", "Ada Obi", " "],
    ["an empty value", "client_name", " ", "Ada Obi"],
    ["an invalid email", "client_email", "ada at acme", "ada@acme.test"],
    ["an invalid date", "date_of_call", "3 December", "3 December 2026"],
    ["a reworded price", "estimated_pricing", "NGN 1.5m", "We quoted ₦1,500,000"],
  ] as const)("drops %s", (_name, key, value, passage) => {
    expect(
      usableSuggestions(extraction({ [key]: { value, passage } }), source),
    ).toEqual({});
  });
});

describe("prefill", () => {
  const suggestions = {
    client_name: { value: "Ada", passage: "Ada" },
    company_name: { value: "Acme", passage: "Acme" },
  };

  it("fills empty fields and never overwrites a value", () => {
    const filled = prefill(toInput({ client_name: "Typed" }), suggestions);
    expect(filled).toMatchObject({ client_name: "Typed", company_name: "Acme" });
  });

  it("tells a failed pre-fill from one that found nothing", () => {
    expect(readSuggestions(null)).toBeNull();
    expect(readSuggestions({})).toEqual({});
    expect(readSuggestions({ ...suggestions, other: suggestions.client_name })).toEqual(
      suggestions,
    );
  });
});
