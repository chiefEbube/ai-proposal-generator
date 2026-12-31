import { describe, expect, it } from "vitest";
import { navItemsFor } from "./nav";

const hrefs = (role: "admin" | "salesperson") =>
  navItemsFor(role).map((item) => item.href);

describe("navItemsFor", () => {
  it("shows Approvals to admins only", () => {
    expect(hrefs("salesperson")).toEqual(["/proposals", "/log"]);
    expect(hrefs("admin")).toEqual(["/proposals", "/approvals", "/log"]);
  });
});
