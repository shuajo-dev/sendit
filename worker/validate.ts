import { HttpError } from "./http";

type Body = Record<string, unknown>;

const bad = (key: string, what: string) => new HttpError(400, "invalid_body", `${key} ${what}`);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function readJson(req: Request): Promise<Body> {
  let data: unknown;
  try {
    data = await req.json();
  } catch {
    throw new HttpError(400, "invalid_json", "Request body must be valid JSON");
  }
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    throw new HttpError(400, "invalid_json", "Request body must be a JSON object");
  }
  return data as Body;
}

export function uuid(body: Body, key: string): string {
  const v = body[key];
  if (typeof v !== "string" || !UUID_RE.test(v)) throw bad(key, "must be a UUID");
  return v;
}

export function optionalString(body: Body, key: string, maxLen: number): string | null {
  const v = body[key];
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") throw bad(key, "must be a string");
  if (v.length > maxLen) throw bad(key, `must be at most ${maxLen} characters`);
  return v;
}

export function int(body: Body, key: string): number {
  const v = body[key];
  if (typeof v !== "number" || !Number.isInteger(v)) throw bad(key, "must be an integer");
  return v;
}

export function optionalInt(body: Body, key: string): number | null {
  const v = body[key];
  if (v === undefined || v === null) return null;
  return int(body, key);
}

export function oneOf<T extends string>(body: Body, key: string, values: readonly T[]): T {
  const v = body[key];
  if (typeof v !== "string" || !(values as readonly string[]).includes(v)) {
    throw bad(key, `must be one of: ${values.join(", ")}`);
  }
  return v as T;
}
