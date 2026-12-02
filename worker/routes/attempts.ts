import { CLOCK_SKEW_MS } from "../../shared/constants";
import { HttpError, json } from "../http";
import type { Route } from "../http";
import { int, oneOf, optionalInt, readJson, uuid } from "../validate";
import { createAttempt, deleteAttempt, getAttempt } from "../db/attempts";
import { getProblem } from "../db/problems";
import { closeIfIdle, getSession } from "../db/sessions";

export const attemptRoutes: Route[] = [
  {
    method: "POST",
    path: "/api/attempts",
    auth: "user",
    handler: async (req, ctx) => {
      const body = await readJson(req);
      const id = uuid(body, "id");
      const sessionId = uuid(body, "sessionId");
      const problemId = uuid(body, "problemId");
      const startedAt = optionalInt(body, "startedAt");
      const endedAt = int(body, "endedAt");
      const result = oneOf(body, "result", ["fell", "sent"] as const);
      // Only impossible values are rejected: old timestamps are legitimate (drift, queued retries),
      // but a future one would keep the session from ever idling out.
      const maxTs = ctx.now + CLOCK_SKEW_MS;
      for (const [key, v] of [["startedAt", startedAt], ["endedAt", endedAt]] as const) {
        if (v !== null && (v < 0 || v > maxTs)) {
          throw new HttpError(400, "invalid_body", `${key} is outside the allowed range`);
        }
      }
      if (startedAt !== null && startedAt > endedAt) {
        throw new HttpError(400, "invalid_body", "startedAt must not be after endedAt");
      }

      const db = ctx.env.DB;
      const userId = ctx.user!.id;
      await closeIfIdle(db, userId, ctx.now);
      const session = await getSession(db, userId, sessionId);
      if (!session) throw new HttpError(404, "not_found", "Session not found");

      // A retry of an already-stored attempt succeeds even if the session has since closed.
      const existing = await getAttempt(db, userId, id);
      if (existing) return json(existing, 200);

      if (session.endedAt !== null) throw new HttpError(409, "session_closed", "Session has ended");
      const problem = await getProblem(db, userId, problemId);
      if (!problem || problem.gymId !== session.gymId) {
        throw new HttpError(404, "not_found", "Problem not found at this gym");
      }
      const { attempt, created } = await createAttempt(db, userId, {
        id,
        sessionId,
        problemId,
        startedAt,
        endedAt,
        result,
      });
      if (!attempt) throw new HttpError(404, "not_found", "Attempt not found");
      return json(attempt, created ? 201 : 200);
    },
  },
  {
    method: "DELETE",
    path: "/api/attempts/:id",
    auth: "user",
    handler: async (_req, ctx) => {
      await closeIfIdle(ctx.env.DB, ctx.user!.id, ctx.now);
      const out = await deleteAttempt(ctx.env.DB, ctx.user!.id, ctx.params.id);
      if (out === "not_found") throw new HttpError(404, "not_found", "Attempt not found");
      if (out === "session_closed") throw new HttpError(409, "session_closed", "Session has ended");
      return new Response(null, { status: 204 });
    },
  },
];
