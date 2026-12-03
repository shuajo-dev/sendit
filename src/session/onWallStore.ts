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

let memory: Starts = {};

const isEntry = (v: unknown): v is Entry => {
  const e = v as Entry | null;
  return typeof e?.sessionId === "string" && typeof e.t === "number" && Number.isFinite(e.t);
};

/** Every stored value, valid or not, so stale ones can be found and removed. */
function readRaw(): Record<string, unknown> {
  try {
    const raw = localStorage.getItem(ONWALL_KEY);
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
    localStorage.setItem(ONWALL_KEY, JSON.stringify(starts));
  } catch {
    // Kept in memory only.
  }
}

export function start(sessionId: string, problemId: string, now: number): void {
  write({ ...read(), [problemId]: { sessionId, t: now } });
}

/** The Start moment for this problem in this session; an entry from anywhere else is cleared. */
export function get(sessionId: string, problemId: string): number | null {
  const raw = readRaw();
  if (!(problemId in raw)) return null;
  const v = raw[problemId];
  if (isEntry(v) && v.sessionId === sessionId) return v.t;
  clear(problemId);
  return null;
}

export function clear(problemId: string): void {
  const raw = readRaw();
  if (!(problemId in raw)) return;
  const starts = read();
  delete starts[problemId];
  write(starts);
}
