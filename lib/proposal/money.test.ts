import { describe, expect, it } from "vitest";
import { unquotedAmounts } from "./money";

const flag = (text: string, pricing: string | null = null) =>
  unquotedAmounts([text], pricing);

describe("unquotedAmounts", () => {
  it.each([
    "₦500,000",
    "NGN 500,000",
    "N500,000",
    "$5k",
    "USD 1,200.50",
    "£300",
    "2 million naira",
    "4000 dollars",
  ])("flags %s", (amount) => {
    expect(flag(`It costs ${amount} in total.`)).toEqual([amount]);
  });

  it.each([
    ["₦500,000", "NGN 500,000"],
    ["N2m", "₦2,000,000"],
    ["$5k", "5,000 per month"],
    ["2 million naira", "₦2 million"],
  ])("accepts %s when quoted as %s", (amount, pricing) => {
    expect(flag(`It costs ${amount}.`, pricing)).toEqual([]);
  });

  it("flags the same figure in another currency", () => {
    expect(flag("Only $500.", "₦500")).toEqual(["$500"]);
  });

  it("ignores figures that are not money", () => {
    expect(
      flag("In 2026 we train 500 staff across 3 sites in 2 months, 50% online."),
    ).toEqual([]);
  });
});
