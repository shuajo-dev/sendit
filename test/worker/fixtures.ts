import { call, createUser } from "./helpers";
import type { App } from "./helpers";

export const T0 = 1_700_000_000_000;
export const HOUR = 60 * 60 * 1000;
export const DAY = 24 * HOUR;
export const uniq = (p: string) => `${p}-${crypto.randomUUID()}@example.com`;
export const newUser = (p = "u") => createUser(uniq(p));
export const uid = () => crypto.randomUUID();

export const BHIVE_BLUE = "bhive-blue";
export const BHIVE_RED = "bhive-red";
export const GC_V3 = "goodclimbs-v3";

export async function startSession(app: App, cookie: string, gymId = "bhive", id = uid()) {
  const res = await call(app, "POST", "/api/sessions", { cookie, body: { id, gymId } });
  return { id, res };
}

export async function addProblem(app: App, cookie: string, sessionId: string, gradeId = BHIVE_BLUE, label?: string) {
  const id = uid();
  const res = await call(app, "POST", "/api/problems", { cookie, body: { id, sessionId, gradeId, label } });
  return { id, res };
}

export async function addAttempt(
  app: App,
  cookie: string,
  sessionId: string,
  problemId: string,
  endedAt: number,
  result: "fell" | "sent" = "fell",
  startedAt?: number,
) {
  const id = uid();
  const res = await call(app, "POST", "/api/attempts", {
    cookie,
    body: { id, sessionId, problemId, endedAt, result, ...(startedAt === undefined ? {} : { startedAt }) },
  });
  return { id, res };
}
