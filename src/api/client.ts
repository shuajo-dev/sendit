import type { ApiErrorBody } from "../../shared/types";

export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

let onUnauthenticated: (() => void) | null = null;

/** Register the app-wide handler for a 401 (session missing or expired). */
export function setOnUnauthenticated(fn: (() => void) | null): void {
  onUnauthenticated = fn;
}

function isErrorBody(v: unknown): v is ApiErrorBody {
  const e = (v as ApiErrorBody | null)?.error;
  return typeof e?.code === "string" && typeof e.message === "string";
}

/**
 * Call the SendIt API. JSON in and out; a body (and its Content-Type) is sent
 * only when one is given. Non-2xx responses throw ApiError; a 401 also calls
 * the registered onUnauthenticated handler once.
 */
export async function api<T>(method: Method, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const init: RequestInit = { method, headers, credentials: "same-origin" };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }

  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    throw new ApiError(0, "network", "Couldn't reach SendIt. Check your connection.");
  }

  if (!res.ok) {
    if (res.status === 401) onUnauthenticated?.();
    let parsed: unknown = null;
    try {
      parsed = await res.json();
    } catch {
      // Not JSON (proxy page, HTML error): fall through to "unknown".
    }
    if (isErrorBody(parsed)) throw new ApiError(res.status, parsed.error.code, parsed.error.message);
    throw new ApiError(res.status, "unknown", `Request failed (${res.status})`);
  }

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}
