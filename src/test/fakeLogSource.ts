import { vi } from "vitest";
import type { Attempt, ClimbSession, Gym, OpenProject, Problem, ProgressionRow, SessionDetail } from "../../shared/types";
import type { LogSource, QueuedOp } from "../data/LogSource";

export const BHIVE: Gym = {
  id: "bhive",
  slug: "bhive",
  name: "BHive",
  scaleKind: "color",
  grades: (["green", "yellow", "red", "black", "blue", "pink", "teal", "orange"] as const).map((key, i) => ({
    id: `bhive-${key}`,
    gymId: "bhive",
    label: key === "orange" ? "Wildcard" : key[0]!.toUpperCase() + key.slice(1),
    sortOrder: key === "orange" ? null : i + 1,
    colorKey: key,
    vMin: null,
    vMax: null,
  })),
};

export const GOODCLIMBS: Gym = {
  id: "goodclimbs", slug: "goodclimbs", name: "Goodclimbs", scaleKind: "v",
  grades: [0, 1, 2, 3, 4].map((v) => ({ id: `goodclimbs-v${v}`, gymId: "goodclimbs", label: `V${v}`, sortOrder: v, colorKey: null, vMin: v, vMax: v })),
};

export const BOULDERSPACE: Gym = {
  id: "boulderspace", slug: "boulderspace", name: "Boulder Space", scaleKind: "v",
  grades: [0, 1, 2, 3].map((v) => ({ id: `boulderspace-v${v}`, gymId: "boulderspace", label: `V${v}`, sortOrder: v, colorKey: null, vMin: v, vMax: v })),
};

export const BOULDERWORLD: Gym = {
  id: "boulderworld", slug: "boulderworld", name: "Boulderworld", scaleKind: "slices",
  grades: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `boulderworld-${n}`, gymId: "boulderworld", label: String(n), sortOrder: n, colorKey: null, vMin: null, vMax: null })),
};

/** The four seeded gyms, in name order like the API. */
export const ALL_GYMS = [BHIVE, BOULDERSPACE, BOULDERWORLD, GOODCLIMBS];

let seq = 0;
const id = (p: string) => `${p}-${++seq}`;

/** In-memory LogSource for screen tests. Every method is a spy; drops are emitted by hand. */
export function fakeLogSource(init: { detail?: SessionDetail; open?: ClimbSession | null; recent?: ClimbSession[]; projects?: OpenProject[]; gyms?: Gym[]; pending?: number; progression?: Record<string, ProgressionRow[]> } = {}) {
  const pendingCbs = new Set<(n: number) => void>();
  const droppedCbs = new Set<(op: QueuedOp, status: number) => void>();
  let detail = init.detail;
  let pending = init.pending ?? 0;
  let idleWaiters: (() => void)[] = [];

  const source = {
    gyms: vi.fn(async () => init.gyms ?? ALL_GYMS),
    openSession: vi.fn(async () => init.open ?? null),
    recentSessions: vi.fn(async () => init.recent ?? []),
    startSession: vi.fn(async (gymId: string): Promise<ClimbSession> => ({ id: id("s"), gymId, startedAt: Date.now(), endedAt: null })),
    getSession: vi.fn(async (sid: string) => {
      if (!detail || detail.session.id !== sid) throw new Error("not found");
      return structuredClone(detail);
    }),
    endSession: vi.fn(async () => undefined),
    openProjects: vi.fn(async () => init.projects ?? []),
    progression: vi.fn(async (gymId: string): Promise<ProgressionRow[]> => structuredClone(init.progression?.[gymId] ?? [])),
    addProblem: vi.fn(async (p: { sessionId: string; gradeId: string; label: string | null }): Promise<Problem> => ({
      id: id("p"), gymId: p.gradeId.split("-")[0]!, gradeId: p.gradeId, label: p.label, createdAt: Date.now(),
    })),
    logAttempt: vi.fn(async (a: Omit<Attempt, "id">): Promise<Attempt> => ({ ...a, id: id("a") })),
    undoAttempt: vi.fn(async () => undefined),
    pendingCount: vi.fn(() => pending),
    whenIdle: vi.fn(() => (pending === 0 ? Promise.resolve() : new Promise<void>((r) => idleWaiters.push(r)))),
    kick: vi.fn(),
    onPendingChange: vi.fn((cb: (n: number) => void) => {
      pendingCbs.add(cb);
      return () => void pendingCbs.delete(cb);
    }),
    onDropped: vi.fn((cb: (op: QueuedOp, status: number) => void) => {
      droppedCbs.add(cb);
      return () => void droppedCbs.delete(cb);
    }),
  } satisfies LogSource;

  return {
    source,
    setDetail: (d: SessionDetail) => void (detail = d),
    emitPending: (n: number) => pendingCbs.forEach((cb) => cb(n)),
    /** Move the fake queue to `n` ops; at 0, everything awaiting whenIdle() resolves. */
    setPending: (n: number) => {
      pending = n;
      pendingCbs.forEach((cb) => cb(n));
      if (n === 0) {
        idleWaiters.forEach((r) => r());
        idleWaiters = [];
      }
    },
    emitDropped: (op: QueuedOp, status: number) => droppedCbs.forEach((cb) => cb(op, status)),
  };
}
