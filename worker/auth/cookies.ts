import { SESSION_COOKIE } from "../../shared/constants";

const FLAGS = "HttpOnly; Secure; SameSite=Lax; Path=/";

/** Set-Cookie value for a session token; Max-Age is the time left until `expiresAt`. */
export function sessionCookie(token: string, expiresAt: number, now: number): string {
  const maxAge = Math.max(0, Math.floor((expiresAt - now) / 1000));
  return `${SESSION_COOKIE}=${token}; Max-Age=${maxAge}; ${FLAGS}`;
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; Max-Age=0; ${FLAGS}`;
}

/** Reads one cookie from the Cookie header. Never throws; returns null if absent. */
export function readCookie(req: Request, name: string): string | null {
  const header = req.headers.get("Cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return null;
}
