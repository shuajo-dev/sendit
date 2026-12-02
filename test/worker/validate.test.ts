import { describe, expect, it } from "vitest";
import { HttpError } from "../../worker/http";
import { int, oneOf, optionalInt, optionalString, readJson, uuid } from "../../worker/validate";

const fails = (fn: () => unknown, code: string) => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(HttpError);
    expect((e as HttpError).status).toBe(400);
    expect((e as HttpError).code).toBe(code);
    return;
  }
  throw new Error("expected throw");
};

describe("validate", () => {
  it("readJson rejects malformed and non-object JSON", async () => {
    const mk = (b: string) => new Request("http://localhost/", { method: "POST", body: b });
    await expect(readJson(mk("{nope"))).rejects.toMatchObject({ code: "invalid_json" });
    await expect(readJson(mk("[1]"))).rejects.toMatchObject({ code: "invalid_json" });
    expect(await readJson(mk('{"a":1}'))).toEqual({ a: 1 });
  });

  it("field helpers accept good values and throw invalid_body otherwise", () => {
    const id = "123e4567-e89b-12d3-a456-426614174000";
    expect(uuid({ id }, "id")).toBe(id);
    fails(() => uuid({ id: "x" }, "id"), "invalid_body");
    expect(optionalString({}, "s", 5)).toBeNull();
    fails(() => optionalString({ s: "toolong" }, "s", 5), "invalid_body");
    fails(() => optionalString({ s: 3 }, "s", 5), "invalid_body");
    expect(int({ n: 3 }, "n")).toBe(3);
    fails(() => int({ n: 1.5 }, "n"), "invalid_body");
    expect(optionalInt({}, "n")).toBeNull();
    fails(() => optionalInt({ n: "1" }, "n"), "invalid_body");
    expect(oneOf({ r: "sent" }, "r", ["fell", "sent"] as const)).toBe("sent");
    fails(() => oneOf({ r: "x" }, "r", ["fell", "sent"] as const), "invalid_body");
  });
});
