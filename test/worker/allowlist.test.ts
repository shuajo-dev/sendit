import { describe, expect, it } from "vitest";
import { isAllowed } from "../../worker/auth/allowlist";

describe("isAllowed", () => {
  it("trims and lower-cases both sides", () => {
    expect(isAllowed(" Josh@X.com ", true, "a@b.com, josh@x.com")).toBe(true);
    expect(isAllowed("josh@x.com", true, " A@B.com ,JOSH@X.COM")).toBe(true);
  });
  it("rejects unlisted emails", () => {
    expect(isAllowed("eve@x.com", true, "a@b.com, josh@x.com")).toBe(false);
  });
  it("rejects everything for an empty list, including empty emails", () => {
    expect(isAllowed("josh@x.com", true, "")).toBe(false);
    expect(isAllowed("", true, "")).toBe(false);
    expect(isAllowed("", true, " , ")).toBe(false);
  });
  it("rejects unverified emails even when listed", () => {
    expect(isAllowed("josh@x.com", false, "josh@x.com")).toBe(false);
  });
  it("does not match on substrings", () => {
    expect(isAllowed("josh@x.com", true, "ajosh@x.com.au")).toBe(false);
  });
});
