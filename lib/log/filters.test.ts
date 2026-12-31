import { describe, expect, it } from "vitest";
import { filterQuery, parseLogFilters } from "./filters";

describe("parseLogFilters", () => {
  it("accepts an empty submitted form", () => {
    expect(parseLogFilters({ q: "", status: "", event: "", from: "" })).toEqual({
      ok: true,
      filters: {},
    });
  });

  it("reads every filter and cleans the search", () => {
    expect(
      parseLogFilters({
        q: ' Acme*" ',
        status: "sent",
        event: "approved",
        outcome: "success",
        from: "2026-12-01",
        to: "2026-12-01",
        before: "42",
      }),
    ).toEqual({
      ok: true,
      filters: {
        q: "Acme",
        status: "sent",
        event: "approved",
        outcome: "success",
        from: "2026-12-01",
        to: "2026-12-01",
        before: 42,
      },
    });
  });

  it.each([
    { status: "deleted" },
    { event: "nope" },
    { outcome: "maybe" },
    { from: "2026-02-30" },
    { to: "yesterday" },
    { proposal: "1 or 1=1" },
    { before: "-1" },
    { from: "2026-12-02", to: "2026-12-01" },
  ])("refuses %j rather than ignoring it", (params) => {
    expect(parseLogFilters(params).ok).toBe(false);
  });

  it("builds a query string from the filters that are set", () => {
    expect(filterQuery({ q: "a&b", status: "sent" })).toBe("q=a%26b&status=sent");
    expect(filterQuery({}, 7)).toBe("before=7");
  });
});
