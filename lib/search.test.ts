import { describe, expect, it } from "vitest";
import { MAX_SEARCH_LENGTH, parseSearch, searchFilter } from "./search";

describe("parseSearch", () => {
  it("is empty when there is no term", () => {
    expect(parseSearch(undefined)).toBe("");
    expect(parseSearch("   ")).toBe("");
  });

  it("removes quotes, backslashes and wildcards", () => {
    expect(parseSearch('a"b\\c*d%e')).toBe("a b c d e");
  });

  it("keeps punctuation in company names", () => {
    expect(parseSearch("Acme (Lagos), Inc.")).toBe("Acme (Lagos), Inc.");
  });

  it("takes the first value and limits its length", () => {
    expect(parseSearch(["one", "two"])).toBe("one");
    expect(parseSearch("x".repeat(500))).toHaveLength(MAX_SEARCH_LENGTH);
  });
});

describe("searchFilter", () => {
  it("quotes the value, so it cannot add conditions", () => {
    expect(searchFilter("a,status.eq.sent")).toBe(
      'client_name.ilike."*a,status.eq.sent*",company_name.ilike."*a,status.eq.sent*"',
    );
  });
});
