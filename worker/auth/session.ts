import { SESSION_RENEW_WITHIN_MS, SESSION_TTL_MS } from "../../shared/constants";
import type { Me } from "../../shared/types";

function base64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** SHA-256 hex. Only this digest is stored; the raw token lives only in the cookie. */
export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function createAuthSession(
  db: D1Database,
  userId: string,
  now: number,
): Promise<{ token: string; expiresAt: number }> {
  const token = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const expiresAt = now + SESSION_TTL_MS;
  await db
    .prepare("INSERT INTO auth_sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
    .bind(await hashToken(token), userId, expiresAt, now)
    .run();
  return { token, expiresAt };
}

interface SessionRow {
  expires_at: number;
  id: string;
  email: string;
  name: string;
  is_demo: number;
}

/**
 * Looks up a session. Expired rows are deleted here (lazily). A session with less than
 * SESSION_RENEW_WITHIN_MS left is extended to a full TTL and flagged `renewed`.
 */
export async function resolveAuthSession(
  db: D1Database,
  token: string,
  now: number,
): Promise<{ user: Me; expiresAt: number; renewed: boolean } | null> {
  const hash = await hashToken(token);
  const row = await db
    .prepare(
      `SELECT s.expires_at, u.id, u.email, u.name, u.is_demo
       FROM auth_sessions s JOIN users u ON u.id = s.user_id
       WHERE s.id = ?`,
    )
    .bind(hash)
    .first<SessionRow>();
  if (!row) return null;

  if (row.expires_at <= now) {
    await db.prepare("DELETE FROM auth_sessions WHERE id = ?").bind(hash).run();
    return null;
  }

  const user: Me = { id: row.id, email: row.email, name: row.name, isDemo: row.is_demo === 1 };
  if (row.expires_at - now < SESSION_RENEW_WITHIN_MS) {
    const expiresAt = now + SESSION_TTL_MS;
    await db.prepare("UPDATE auth_sessions SET expires_at = ? WHERE id = ?").bind(expiresAt, hash).run();
    return { user, expiresAt, renewed: true };
  }
  return { user, expiresAt: row.expires_at, renewed: false };
}

export async function deleteAuthSession(db: D1Database, token: string): Promise<void> {
  await db.prepare("DELETE FROM auth_sessions WHERE id = ?").bind(await hashToken(token)).run();
}
