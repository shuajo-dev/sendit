/**
 * When the climber tapped Start on each problem, so the on-wall timer survives
 * a reload or the phone locking mid-climb. Best effort: without localStorage
 * it lives in memory for this visit.
 *
 * Each entry records the session it was started in. A problem carries over
 * between sessions (projects), so an entry left by an earlier session (an
 * abandoned Start, a session that idled out) must never come back as a fake
 * on-wall timer or a week-old startedAt. Such entries, and the old format
 * (a bare number), are treated as stale and removed on read.
 */
export const ONWALL_KEY = "sendit_onwall";

interface Entry {
  sessionId: string;
  t: number;
}

type Starts = Record<string, Entry>;

export interface OnWallStore {
  start(sessionId: string, problemId: string, now: number): void;
  /** The Start moment for this problem in this session; an entry from anywhere else is cleared. */
  get(sessionId: string, problemId: string): number | null;
  clear(problemId: string): void;
}

const isEntry = (v: unknown): v is Entry => {
  const e = v as Entry | null;
  return typeof e?.sessionId === "string" && typeof e.t === "number" && Number.isFinite(e.t);
};

/**
 * An on-wall store over `storage()`. When it returns null (or throws) the
 * store lives in memory only; Practice mode passes `() => null` so nothing
 * reaches the device.
 */
export function createOnWallStore(storage: () => Storage | null): OnWallStore {
  let memory: Starts = {};

  /** Every stored value, valid or not, so stale ones can be found and removed. */
  function readRaw(): Record<string, unknown> {
    try {
      const raw = storage()?.getItem(ONWALL_KEY) ?? null;
      if (raw === null) return { ...memory };
      const parsed: unknown = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
    } catch {
      return { ...memory };
    }
  }

  function read(): Starts {
    const out: Starts = {};
    for (const [k, v] of Object.entries(readRaw())) if (isEntry(v)) out[k] = v;
    return out;
  }

  function write(starts: Starts): void {
    memory = starts;
    try {
      storage()?.setItem(ONWALL_KEY, JSON.stringify(starts));
    } catch {
      // Kept in memory only.
    }
  }

  const store: OnWallStore = {
    start(sessionId, problemId, now) {
      write({ ...read(), [problemId]: { sessionId, t: now } });
    },
    get(sessionId, problemId) {
      const raw = readRaw();
      if (!(problemId in raw)) return null;
      const v = raw[problemId];
      if (isEntry(v) && v.sessionId === sessionId) return v.t;
      store.clear(problemId);
      return null;
    },
    clear(problemId) {
      const raw = readRaw();
      if (!(problemId in raw)) return;
      const starts = read();
      delete starts[problemId];
      write(starts);
    },
  };
  return store;
}

/** The device store, backed by localStorage. */
export const deviceOnWallStore = createOnWallStore(() => localStorage);
export const { start, get, clear } = deviceOnWallStore;
