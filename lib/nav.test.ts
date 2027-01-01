import { describe, expect, it } from "vitest";
import { navItemsFor } from "./nav";

const hrefs = (role: "admin" | "salesperson") =>
  navItemsFor(role).map((item) => item.href);

describe("navItemsFor", () => {
  it("shows admins only the approval queue and log", () => {
    expect(hrefs("salesperson")).toEqual(["/proposals", "/log"]);
    expect(hrefs("admin")).toEqual(["/approvals", "/log"]);
  });
});
