import { HttpError, json } from "../http";
import type { Route } from "../http";
import { readJson, uuid } from "../validate";
import { gymExists } from "../db/gyms";
import {
  closeIfIdle,
  createSession,
  endSession,
  getOpenSession,
  getSession,
  getSessionDetail,
  listSessions,
} from "../db/sessions";

const notFound = () => new HttpError(404, "not_found", "Session not found");

export const sessionRoutes: Route[] = [
  {
    method: "POST",
    path: "/api/sessions",
    auth: "user",
    handler: async (req, ctx) => {
      const body = await readJson(req);
      const id = uuid(body, "id");
      const gymId = body.gymId;
      if (typeof gymId !== "string" || gymId === "") {
        throw new HttpError(400, "invalid_body", "gymId must be a string");
      }
      const db = ctx.env.DB;
      await closeIfIdle(db, ctx.user!.id, ctx.now);
      if (!(await gymExists(db, gymId))) throw new HttpError(404, "not_found", "Gym not found");
      const { session, created } = await createSession(db, ctx.user!.id, id, gymId, ctx.now);
      if (!session) throw notFound(); // id belongs to someone else: indistinguishable from absent
      return json(session, created ? 201 : 200);
    },
  },
  {
    method: "GET",
    path: "/api/sessions",
    auth: "user",
    handler: async (_req, ctx) => {
      await closeIfIdle(ctx.env.DB, ctx.user!.id, ctx.now);
      return json(await listSessions(ctx.env.DB, ctx.user!.id, ctx.url.searchParams.get("gym")));
    },
  },
  // Must precede /api/sessions/:id: the router is first-match.
  {
    method: "GET",
    path: "/api/sessions/open",
    auth: "user",
    handler: async (_req, ctx) => {
      await closeIfIdle(ctx.env.DB, ctx.user!.id, ctx.now);
      return json(await getOpenSession(ctx.env.DB, ctx.user!.id));
    },
  },
  {
    method: "GET",
    path: "/api/sessions/:id",
    auth: "user",
    handler: async (_req, ctx) => {
      const db = ctx.env.DB;
      await closeIfIdle(db, ctx.user!.id, ctx.now);
      const session = await getSession(db, ctx.user!.id, ctx.params.id);
      if (!session) throw notFound();
      return json(await getSessionDetail(db, ctx.user!.id, session, ctx.now));
    },
  },
  {
    method: "PATCH",
    path: "/api/sessions/:id",
    auth: "user",
    handler: async (req, ctx) => {
      const body = await readJson(req);
      if (Object.keys(body).length !== 1 || body.ended !== true) {
        throw new HttpError(400, "invalid_body", "Body must be { ended: true }");
      }
      await closeIfIdle(ctx.env.DB, ctx.user!.id, ctx.now);
      const session = await endSession(ctx.env.DB, ctx.user!.id, ctx.params.id, ctx.now);
      if (!session) throw notFound();
      return json(session);
    },
  },
];
