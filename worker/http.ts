import type { Me } from "../shared/types";

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export function json(data: unknown, status = 200, headers?: HeadersInit): Response {
  return Response.json(data, { status, headers });
}

export function errorResponse(status: number, code: string, message: string): Response {
  return json({ error: { code, message } }, status);
}

/** The slice of Arctic's `Google` that the auth routes use; tests pass a stub. */
export interface GoogleClient {
  createAuthorizationURL(state: string, codeVerifier: string, scopes: string[]): URL;
  validateAuthorizationCode(code: string, codeVerifier: string): Promise<{ idToken(): string }>;
}

export interface Ctx {
  env: Env;
  user: Me | null;
  params: Record<string, string>;
  now: number;
  url: URL;
  /** Built lazily so routes that never touch Google never construct the client. */
  google: () => GoogleClient;
}

export type Handler = (req: Request, ctx: Ctx) => Promise<Response>;

export interface Route {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  auth: "public" | "user";
  /** Opt-out from the demo write guard (logout, demo login). */
  demoAllowed?: true;
  handler: Handler;
}

export interface AppDeps {
  now: () => number;
  google: (env: Env) => GoogleClient;
}
