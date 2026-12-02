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

// TODO(Task 5): replace with the real Google client type.
export type GoogleClient = unknown;

export interface Ctx {
  env: Env;
  user: Me | null;
  params: Record<string, string>;
  now: number;
  url: URL;
}

export type Handler = (req: Request, ctx: Ctx) => Promise<Response>;

export interface Route {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  auth: "public" | "user";
  handler: Handler;
}

export interface AppDeps {
  now: () => number;
  google: (env: Env) => GoogleClient;
}
