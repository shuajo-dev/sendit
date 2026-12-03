import type { Attempt, ClimbSession, Gym, OpenProject, Problem, Progression, SessionDetail } from "../../shared/types";
import { ApiError, api } from "../api/client";
import type { LogSource, QueuedOp } from "./LogSource";
import { RetryQueue } from "./retryQueue";
import type { Schedule } from "./retryQueue";

interface Options {
  storage?: Storage | null;
  schedule?: Schedule;
  now?: () => number;
  uuid?: () => string;
}

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** Map an api() outcome to the queue's terms: a status, or a throw for "never reached the server". */
async function send(op: QueuedOp): Promise<{ status: number }> {
  try {
    await api<unknown>(op.method, op.path, op.body);
    return { status: 200 };
  } catch (e) {
    if (e instanceof ApiError && e.status !== 0) {
      // Undo of an attempt the server no longer has: the goal (it's gone) is met.
      if (e.status === 404 && op.method === "DELETE" && op.path.startsWith("/api/attempts/")) return { status: 204 };
      return { status: e.status };
    }
    throw e;
  }
}

/** The session a queued op belongs to, when the op says. */
export function opSessionId(op: QueuedOp): string | null {
  const body = op.body as { sessionId?: unknown } | undefined;
  if (typeof body?.sessionId === "string") return body.sessionId;
  const m = /^\/api\/sessions\/([^/]+)$/.exec(op.path);
  return m ? decodeURIComponent(m[1]!) : null;
}

const isEnd = (op: QueuedOp, id: string) => op.method === "PATCH" && op.path === `/api/sessions/${encodeURIComponent(id)}`;

/**
 * The signed-in log, backed by the API. Reads go straight to the server and are
 * overlaid with writes still in the queue, so a reload never hides an attempt
 * that is waiting to be saved. Writes get a client UUID, join the queue and
 * return the row at once (optimistic). Starting a session is the exception: it
 * is sent right away, because the live screen needs the session on the server.
 */
export function createApiLogSource(opts: Options = {}): LogSource {
  const now = opts.now ?? Date.now;
  const uuid = opts.uuid ?? (() => crypto.randomUUID());
  const queue = new RetryQueue(send, opts.storage === undefined ? defaultStorage() : opts.storage, opts.schedule ?? ((fn, ms) => void setTimeout(fn, ms)));
  /** Gym of each session this tab has seen, to fill in optimistic problems. */
  const gymOf = new Map<string, string>();
  /** A start that failed: retrying reuses its id so an ambiguous failure cannot make two sessions. */
  let failedStart: { gymId: string; id: string } | null = null;

  const enqueue = (op: Omit<QueuedOp, "at">) => queue.enqueue({ ...op, at: now() });

  const endedLocally = (s: ClimbSession): ClimbSession => {
    if (s.endedAt !== null) return s;
    const end = queue.pending().find((op) => isEnd(op, s.id));
    return end ? { ...s, endedAt: end.at ?? now() } : s;
  };

  function overlay(detail: SessionDetail): SessionDetail {
    const sid = detail.session.id;
    const session = endedLocally(detail.session);
    const problems = [...detail.problems];
    let attempts = [...detail.attempts];
    for (const op of queue.pending()) {
      if (op.method === "POST" && op.path === "/api/problems") {
        const b = op.body as { id: string; sessionId: string; gradeId: string; label: string | null };
        if (b.sessionId === sid && !problems.some((p) => p.id === b.id)) {
          problems.push({ id: b.id, gymId: session.gymId, gradeId: b.gradeId, label: b.label, createdAt: op.at ?? now() });
        }
      } else if (op.method === "POST" && op.path === "/api/attempts") {
        const a = op.body as Attempt;
        if (a.sessionId === sid && !attempts.some((x) => x.id === a.id)) attempts.push(a);
      } else if (op.method === "DELETE" && op.path.startsWith("/api/attempts/")) {
        const id = decodeURIComponent(op.path.slice("/api/attempts/".length));
        attempts = attempts.filter((a) => a.id !== id);
      }
    }
    attempts.sort((a, b) => a.endedAt - b.endedAt);
    return { session, problems, attempts };
  }

  const source: LogSource = {
    gyms: () => api<Gym[]>("GET", "/api/gyms"),

    async openSession() {
      const s = await api<ClimbSession | null>("GET", "/api/sessions/open");
      if (!s) return null;
      gymOf.set(s.id, s.gymId);
      return endedLocally(s).endedAt === null ? s : null;
    },

    async recentSessions() {
      return (await api<ClimbSession[]>("GET", "/api/sessions")).map(endedLocally);
    },

    async startSession(gymId) {
      const id = failedStart?.gymId === gymId ? failedStart.id : uuid();
      try {
        const s = await api<ClimbSession>("POST", "/api/sessions", { id, gymId });
        failedStart = null;
        gymOf.set(s.id, s.gymId);
        return s;
      } catch (e) {
        failedStart = { gymId, id };
        throw e;
      }
    },

    async getSession(id) {
      const detail = overlay(await api<SessionDetail>("GET", `/api/sessions/${encodeURIComponent(id)}`));
      gymOf.set(id, detail.session.gymId);
      return detail;
    },

    async endSession(id) {
      enqueue({ id: uuid(), method: "PATCH", path: `/api/sessions/${encodeURIComponent(id)}`, body: { ended: true } });
    },

    openProjects: (gymId) => api<OpenProject[]>("GET", `/api/problems?gym=${encodeURIComponent(gymId)}&open=1`),

    progression: async (gymId) => (await api<Progression>("GET", `/api/progression?gym=${encodeURIComponent(gymId)}`)).rows,

    async addProblem(p) {
      const problem: Problem = { id: uuid(), gymId: gymOf.get(p.sessionId) ?? "", gradeId: p.gradeId, label: p.label, createdAt: now() };
      enqueue({ id: problem.id, method: "POST", path: "/api/problems", body: { id: problem.id, sessionId: p.sessionId, gradeId: p.gradeId, label: p.label } });
      return problem;
    },

    async logAttempt(a) {
      const attempt: Attempt = { ...a, id: uuid() };
      enqueue({ id: attempt.id, method: "POST", path: "/api/attempts", body: attempt });
      return attempt;
    },

    async undoAttempt(id) {
      // If the POST is still queued, FIFO sends it first and this DELETE removes it.
      enqueue({ id: `${id}:delete`, method: "DELETE", path: `/api/attempts/${encodeURIComponent(id)}` });
    },

    pendingCount: () => queue.size(),
    whenIdle: () => queue.whenIdle(),
    onPendingChange: (cb) => queue.onChange(cb),
    onDropped: (cb) => queue.onDropped(cb),
    kick: () => queue.kick(),
  };

  if (typeof window !== "undefined") window.addEventListener("online", () => queue.kick());
  return source;
}

let shared: LogSource | null = null;

/** The app's one API log source (one queue per tab). */
export function apiLogSource(): LogSource {
  shared ??= createApiLogSource();
  return shared;
}
