import type { Attempt, ClimbSession, Gym, Problem, SessionDetail } from "../../shared/types";
import type { LogSource } from "./LogSource";

interface Options {
  uuid?: () => string;
}

/**
 * The Practice mode log: the same interface as the API source, kept entirely
 * in this object. It is given the gyms up front and never imports the API
 * client, so there is no path from here to the network. Nothing is queued, so
 * there is never anything pending, to retry or to drop. The caller creates one
 * per visit and lets it go; leaving or reloading starts empty.
 */
export function createPracticeLogSource(gyms: Gym[], now: () => number, opts: Options = {}): LogSource {
  const uuid = opts.uuid ?? (() => crypto.randomUUID());
  const sessions = new Map<string, ClimbSession>();
  const problems: Problem[] = [];
  /** Which session each problem was added in. */
  const problemSession = new Map<string, string>();
  let attempts: Attempt[] = [];

  const session = (id: string): ClimbSession => {
    const s = sessions.get(id);
    if (!s) throw new Error("Practice session not found");
    return s;
  };

  return {
    gyms: async () => structuredClone(gyms),

    async openSession() {
      const open = [...sessions.values()].find((s) => s.endedAt === null);
      return open ? { ...open } : null;
    },

    recentSessions: async () => [...sessions.values()].sort((a, b) => b.startedAt - a.startedAt).map((s) => ({ ...s })),

    async startSession(gymId) {
      if (!gyms.some((g) => g.id === gymId)) throw new Error("Unknown gym");
      // Like the server: a new session ends the open one.
      const t = now();
      for (const s of sessions.values()) if (s.endedAt === null) s.endedAt = t;
      const s: ClimbSession = { id: uuid(), gymId, startedAt: t, endedAt: null };
      sessions.set(s.id, s);
      return { ...s };
    },

    async getSession(id): Promise<SessionDetail> {
      const s = session(id);
      return structuredClone({
        session: s,
        problems: problems.filter((p) => problemSession.get(p.id) === id),
        attempts: attempts.filter((a) => a.sessionId === id).sort((a, b) => a.endedAt - b.endedAt),
      });
    },

    async endSession(id) {
      const s = session(id);
      if (s.endedAt === null) s.endedAt = now();
    },

    // No earlier sessions, so no projects carry over.
    openProjects: async () => [],

    // Practice never shows Progression (it is reached only from the signed-in
    // Home), so there is no chart to feed. Empty rows rather than a throw, so a
    // caller that does ask gets the "No sessions at this gym yet." state, not a crash.
    progression: async () => [],

    async addProblem(p) {
      const s = session(p.sessionId);
      const problem: Problem = { id: uuid(), gymId: s.gymId, gradeId: p.gradeId, label: p.label, createdAt: now() };
      problems.push(problem);
      problemSession.set(problem.id, s.id);
      return { ...problem };
    },

    async logAttempt(a) {
      session(a.sessionId);
      const attempt: Attempt = { ...a, id: uuid() };
      attempts.push(attempt);
      return { ...attempt };
    },

    async undoAttempt(id) {
      attempts = attempts.filter((a) => a.id !== id);
    },

    pendingCount: () => 0,
    whenIdle: () => Promise.resolve(),
    kick: () => undefined,
    onPendingChange: () => () => undefined,
    onDropped: () => () => undefined,
  };
}
