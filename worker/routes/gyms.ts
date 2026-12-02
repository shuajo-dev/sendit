import { json } from "../http";
import type { Route } from "../http";
import { listGyms } from "../db/gyms";

export const gymRoutes: Route[] = [
  { method: "GET", path: "/api/gyms", auth: "user", handler: async (_req, ctx) => json(await listGyms(ctx.env.DB)) },
];
