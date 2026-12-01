import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

it("GET /api/health returns ok", async () => {
  const res = await exports.default.fetch("http://example.com/api/health");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});

it("GET /api/nope returns a structured 404", async () => {
  const res = await exports.default.fetch("http://example.com/api/nope");
  expect(res.status).toBe(404);
  expect(await res.json()).toEqual({ error: { code: "not_found", message: "Not found" } });
});
