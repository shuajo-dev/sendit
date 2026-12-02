import type { Attempt, ClimbSession, Grade, Gym, Problem } from "../../shared/types";

const MIN_MS = 60_000;
const HOUR_MS = 60 * MIN_MS;
const DAY_MS = 24 * HOUR_MS;
/** Asia/Manila is UTC+8 all year (no DST), so a fixed offset is exact. */
export const MANILA_OFFSET_MS = 8 * HOUR_MS;

export interface DemoData {
  sessions: ClimbSession[];
  problems: Problem[];
  attempts: Attempt[];
}

/** Small seeded PRNG: same seed, same sequence. Returns floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** ISO-8601 week number (1-53) of the UTC date containing `ts`. */
export function isoWeek(ts: number): number {
  const d = new Date(ts);
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7) + 3); // Thursday of this ISO week
  const firstThursday = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
  const diffDays = (t.getTime() - firstThursday.getTime()) / DAY_MS;
  return 1 + Math.round((diffDays - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
}

/** The generator seed: the ISO week of `now`, so the demo reshuffles weekly. */
export function demoSeed(now: number): number {
  return isoWeek(now);
}

/** UTC ms of local midnight in Manila for the Manila day containing `ts`. */
export function manilaDayStart(ts: number): number {
  return Math.floor((ts + MANILA_OFFSET_MS) / DAY_MS) * DAY_MS - MANILA_OFFSET_MS;
}

/** A UUID-v4-shaped id drawn from the PRNG (deterministic, not cryptographic). */
export function uuidFrom(rng: () => number): string {
  const b = Array.from({ length: 16 }, () => Math.floor(rng() * 256));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = b.map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const LABELS = ["Blue overhang", "Slab traverse", "Corner crimp", "Big dyno", "Sloper arete", "Roof start", "Pinch line", "Mantle top-out"];

/** Blue sends (flashed + sent) planned for the last BHive sessions: a visible slump. */
const SLUMP_TAIL = [5, 4, 2, 1];
const WEEKS = 6;
const POOL_MAX = 4;

interface Item {
  problem: Problem;
  isNew: boolean;
  send: boolean;
  falls: number;
}

export function generateDemoData(now: number, gyms: Gym[], seed: number): DemoData {
  const rng = mulberry32(seed);
  const int = (lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));
  const pick = <T>(xs: T[]): T => xs[Math.floor(rng() * xs.length)]!;
  const shuffle = <T>(xs: T[]): T[] => {
    for (let i = xs.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [xs[i], xs[j]] = [xs[j]!, xs[i]!];
    }
    return xs;
  };

  const bhive = gyms.find((g) => g.slug === "bhive");
  const good = gyms.find((g) => g.slug === "goodclimbs");
  if (!bhive || !good) throw new Error("demo data needs the bhive and goodclimbs gyms");
  const ranked = (g: Gym): Grade[] => g.grades.filter((x) => x.sortOrder !== null).sort((a, b) => a.sortOrder! - b.sortOrder!);
  const blue = bhive.grades.find((g) => g.colorKey === "blue");
  const wildcard = bhive.grades.find((g) => g.sortOrder === null);
  if (!blue) throw new Error("bhive has no blue grade");
  const gradesFor = (g: Gym): Grade[] => (g === bhive ? ranked(g).filter((x) => x.id !== blue.id) : ranked(g).slice(0, 7));

  // 1. Schedule: per week-block 2-3 distinct days, oldest first. Days 2..41 ago keep every
  // session inside [now - 42d, now - 1d]. Slot 0 and 2 are BHive, slot 1 is Goodclimbs.
  const plans: { gym: Gym; dayAgo: number }[] = [];
  for (let w = 0; w < WEEKS; w++) {
    const hi = 41 - 7 * w;
    const lo = Math.max(2, hi - 6);
    const days = shuffle(Array.from({ length: hi - lo + 1 }, (_, i) => lo + i));
    const chosen = days.slice(0, rng() < 0.5 ? 2 : 3).sort((a, b) => b - a);
    chosen.forEach((d, i) => plans.push({ gym: i === 1 ? good : bhive, dayAgo: d }));
  }

  // 2. Scripted blue totals per BHive session (the slump), PRNG-varied before the tail.
  const bhiveCount = plans.filter((p) => p.gym === bhive).length;
  const blueTotals: number[] = [];
  for (let i = 0; i < bhiveCount; i++) {
    const fromEnd = bhiveCount - i;
    blueTotals.push(fromEnd <= SLUMP_TAIL.length ? SLUMP_TAIL[SLUMP_TAIL.length - fromEnd]! : int(5, 7));
  }

  const sessions: ClimbSession[] = [];
  const problems: Problem[] = [];
  const attempts: Attempt[] = [];
  const pool = new Map<string, Problem[]>(); // unsent projects per gym, carried to later sessions
  pool.set(bhive.id, []);
  pool.set(good.id, []);
  let bhiveIdx = 0;

  for (const plan of plans) {
    const { gym } = plan;
    const dayStart = manilaDayStart(now - plan.dayAgo * DAY_MS);
    const startedAt = dayStart + Math.floor(17 * 60 + rng() * 180) * MIN_MS;
    const endedAt = startedAt + int(90, 180) * MIN_MS;
    const session: ClimbSession = { id: uuidFrom(rng), gymId: gym.id, startedAt, endedAt };
    sessions.push(session);
    const gymPool = pool.get(gym.id)!;

    const items: Item[] = [];
    const newProblem = (gradeId: string): Problem => {
      const p: Problem = { id: uuidFrom(rng), gymId: gym.id, gradeId, label: rng() < 0.4 ? pick(LABELS) : null, createdAt: 0 };
      problems.push(p);
      return p;
    };
    const addNew = (gradeId: string, send: boolean) =>
      items.push({ problem: newProblem(gradeId), isNew: true, send, falls: send ? pick([0, 0, 0, 1, 1, 2]) : int(1, 3) });
    const addCarried = (p: Problem, send: boolean) =>
      items.push({ problem: p, isNew: false, send, falls: send ? int(0, 2) : int(1, 2) });
    const takeFromPool = (p: Problem) => gymPool.splice(gymPool.indexOf(p), 1);

    const grades = gradesFor(gym);
    const addRandom = () => {
      if (wildcard && gym === bhive && rng() < 0.1) return addNew(wildcard.id, rng() < 0.5);
      const i = Math.min(grades.length - 1, Math.floor(Math.pow(rng(), 1.4) * grades.length));
      addNew(grades[i]!.id, rng() < Math.max(0.15, 0.9 - (0.8 * i) / grades.length));
    };

    if (gym === bhive) {
      const total = blueTotals[bhiveIdx++]!;
      const carriedBlue = gymPool.find((p) => p.gradeId === blue.id && rng() < 0.7);
      if (carriedBlue) {
        takeFromPool(carriedBlue);
        addCarried(carriedBlue, true);
      }
      for (let i = carriedBlue ? 1 : 0; i < total; i++) addNew(blue.id, true);
      if (rng() < 0.4) addNew(blue.id, false);
      for (let i = int(3, 5); i > 0; i--) addRandom();
    } else {
      for (let i = int(5, 7); i > 0; i--) addRandom();
    }
    // One carried non-blue project from earlier sessions at this gym.
    const carried = gymPool.find((p) => p.gradeId !== blue.id && rng() < 0.6);
    if (carried) {
      const send = rng() < 0.5;
      if (send) takeFromPool(carried);
      addCarried(carried, send);
    }
    // Unsent new problems become projects (blue extras join the pool too, never counted as sends).
    for (const it of items) {
      if (it.isNew && !it.send && gymPool.length < POOL_MAX) gymPool.push(it.problem);
    }

    // 3. Lay attempts out in time: a problem's attempts are consecutive, rests between them.
    const events: { item: Item; result: Attempt["result"]; rest: number; dur: number }[] = [];
    for (const it of shuffle(items)) {
      const results: Attempt["result"][] = Array.from({ length: it.falls }, () => "fell");
      if (it.send) results.push("sent");
      results.forEach((result, k) => {
        const rest = events.length === 0 ? 0 : k === 0 ? int(120, 480) : int(20, 90);
        events.push({ item: it, result, rest, dur: int(20, 120) });
      });
    }
    const window = endedAt - startedAt - 7 * MIN_MS; // 5 min settle-in, 2 min wind-down
    const sumDur = events.reduce((s, e) => s + e.dur, 0) * 1000;
    const sumRest = events.reduce((s, e) => s + e.rest, 0) * 1000;
    const scale = Math.max(0.2, (window - sumDur) / sumRest);
    let t = startedAt + 5 * MIN_MS;
    for (const e of events) {
      t += Math.round(e.rest * 1000 * scale);
      const trueStart = t;
      t += e.dur * 1000;
      if (e.item.isNew && e.item.problem.createdAt === 0) e.item.problem.createdAt = trueStart - 1000;
      attempts.push({
        id: uuidFrom(rng),
        sessionId: session.id,
        problemId: e.item.problem.id,
        startedAt: rng() < 0.2 ? null : trueStart,
        endedAt: t,
        result: e.result,
      });
    }
  }
  return { sessions, problems, attempts };
}
