import { HttpError, json } from "../http";
import type { Route } from "../http";
import { optionalString, readJson, uuid } from "../validate";
import { gradeInGym } from "../db/gyms";
import { createProblem, getProblem, listOpenProjects, listProblems } from "../db/problems";
import { closeIfIdle, getSession } from "../db/sessions";

export const problemRoutes: Route[] = [
  {
    method: "GET",
    path: "/api/problems",
    auth: "user",
    handler: async (_req, ctx) => {
      const gym = ctx.url.searchParams.get("gym");
      if (!gym) throw new HttpError(400, "invalid_query", "gym is required");
      const db = ctx.env.DB;
      await closeIfIdle(db, ctx.user!.id, ctx.now);
      if (ctx.url.searchParams.get("open") === "1") {
        return json(await listOpenProjects(db, ctx.user!.id, gym, ctx.now));
      }
      return json(await listProblems(db, ctx.user!.id, gym));
    },
  },
  {
    method: "POST",
    path: "/api/problems",
    auth: "user",
    handler: async (req, ctx) => {
      const body = await readJson(req);
      const id = uuid(body, "id");
      const sessionId = uuid(body, "sessionId");
      const gradeId = body.gradeId;
      if (typeof gradeId !== "string" || gradeId === "") {
        throw new HttpError(400, "invalid_body", "gradeId must be a string");
      }
      // Trim first so padding does not count against the 60-char limit; empty becomes null.
      const raw = optionalString(body, "label", 1000)?.trim() ?? "";
      if (raw.length > 60) throw new HttpError(400, "invalid_body", "label must be at most 60 characters");
      const label = raw === "" ? null : raw;

      const db = ctx.env.DB;
      const userId = ctx.user!.id;
      await closeIfIdle(db, userId, ctx.now);
      const session = await getSession(db, userId, sessionId);
      if (!session) throw new HttpError(404, "not_found", "Session not found");

      // A retry of an already-stored problem succeeds even if the session has since closed.
      const existing = await getProblem(db, userId, id);
      if (existing) return json(existing, 200);

      if (session.endedAt !== null) throw new HttpError(409, "session_closed", "Session has ended");
      if (!(await gradeInGym(db, gradeId, session.gymId))) {
        throw new HttpError(404, "not_found", "Grade not found at this gym");
      }
      const { problem, created } = await createProblem(db, userId, { id, sessionId, gradeId, label }, ctx.now);
      if (!problem) throw new HttpError(404, "not_found", "Problem not found");
      return json(problem, created ? 201 : 200);
    },
  },
];
