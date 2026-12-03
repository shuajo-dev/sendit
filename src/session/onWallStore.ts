/**
 * When the climber tapped Start on each problem, so the on-wall timer survives
 * a reload or the phone locking mid-climb. Best effort: without localStorage
 * it lives in memory for this visit.
 */
export const ONWALL_KEY = "sendit_onwall";

type Starts = Record<string, number>;

let memory: Starts = {};

function read(): Starts {
  try {
    const raw = localStorage.getItem(ONWALL_KEY);
    if (raw === null) return { ...memory };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const out: Starts = {};
    for (const [k, v] of Object.entries(parsed)) if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    return out;
  } catch {
    return { ...memory };
  }
}

function write(starts: Starts): void {
  memory = starts;
  try {
    localStorage.setItem(ONWALL_KEY, JSON.stringify(starts));
  } catch {
    // Kept in memory only.
  }
}

export function start(problemId: string, now: number): void {
  write({ ...read(), [problemId]: now });
}

export function get(problemId: string): number | null {
  return read()[problemId] ?? null;
}

export function clear(problemId: string): void {
  const starts = read();
  if (!(problemId in starts)) return;
  delete starts[problemId];
  write(starts);
}
