import type { Attempt, ClimbSession, Gym, OpenProject, Problem, ProgressionRow, SessionDetail } from "../../shared/types";

/** A write waiting in the retry queue. Ids are client-generated, so every op is idempotent. */
export interface QueuedOp {
  id: string;
  method: "POST" | "PATCH" | "DELETE";
  path: string;
  body?: unknown;
  /** Client time the op was queued; lets reads overlay not-yet-saved rows. Never sent. */
  at?: number;
}

/**
 * Where the app reads and writes the climbing log. The API-backed source queues
 * writes; Practice mode (Task 11) keeps everything in the browser.
 * Writes return immediately with the client-generated row (optimistic).
 */
export interface LogSource {
  gyms(): Promise<Gym[]>;
  openSession(): Promise<ClimbSession | null>;
  /** Recent sessions, newest first. */
  recentSessions(): Promise<ClimbSession[]>;
  startSession(gymId: string): Promise<ClimbSession>;
  getSession(id: string): Promise<SessionDetail>;
  endSession(id: string): Promise<void>;
  openProjects(gymId: string): Promise<OpenProject[]>;
  /** Flashed / sent / tried-not-sent per (session, grade) at a gym, oldest session first. A read, so the demo may call it. */
  progression(gymId: string): Promise<ProgressionRow[]>;
  addProblem(p: { sessionId: string; gradeId: string; label: string | null }): Promise<Problem>;
  logAttempt(a: Omit<Attempt, "id">): Promise<Attempt>;
  undoAttempt(id: string): Promise<void>;
  pendingCount(): number;
  /** Resolves once every write queued so far has been sent or dropped. */
  whenIdle(): Promise<void>;
  /** Retry queued writes now (back online, signed in again) instead of waiting out a backoff or pause. */
  kick(): void;
  onPendingChange(cb: (n: number) => void): () => void;
  /** A queued write the server refused for good (400/403/404/409). */
  onDropped(cb: (op: QueuedOp, status: number) => void): () => void;
}
