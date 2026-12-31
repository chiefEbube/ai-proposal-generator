import { describe, expect, it } from "vitest";
import { detailItems, errorText, eventLabel, statusText } from "./entries";

describe("log entry text", () => {
  it("names known events and shows unknown ones as stored", () => {
    expect(eventLabel("approved")).toBe("Approved");
    expect(eventLabel("something_new")).toBe("something_new");
    expect(eventLabel("toString")).toBe("toString");
  });

  it("shows the status change only when it changed", () => {
    expect(statusText({ from: "draft", to: "pending_approval" })).toBe(
      "Draft → Pending approval",
    );
    expect(statusText({ from: "draft", to: "draft" })).toBe("Draft");
    expect(statusText({ from: null, to: "draft" })).toBe("Draft");
  });

  it("gives an error for failures only", () => {
    const detail = { message: "Refused", code: "PT409" };
    expect(errorText({ outcome: "failure", detail })).toBe("Refused (PT409)");
    expect(errorText({ outcome: "failure", detail: { error: "Boom" } })).toBe("Boom");
    expect(errorText({ outcome: "failure", detail: null })).toBe("");
    expect(errorText({ outcome: "success", detail })).toBe("");
  });

  it("lists the rest of the detail, skipping what is absent", () => {
    expect(
      detailItems({
        comment: "Shorten the scope",
        version: 2,
        request_id: null,
        unquoted_amounts: ["₦5,000", "$10"],
        accepted_unconfirmed: false,
      }),
    ).toEqual([
      ["Comment", "Shorten the scope"],
      ["Version", "2"],
      ["Amounts not in the pricing", "₦5,000, $10"],
    ]);
  });
});
