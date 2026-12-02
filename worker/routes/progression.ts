import { HttpError, json } from "../http";
import type { Route } from "../http";
import { getProgression } from "../db/progression";
import type { Progression } from "../../shared/types";

export const progressionRoutes: Route[] = [
  {
    method: "GET",
    path: "/api/progression",
    auth: "user",
    handler: async (_req, ctx) => {
      const gymId = ctx.url.searchParams.get("gym");
      if (!gymId) throw new HttpError(400, "invalid_query", "gym is required");
      const body: Progression = { gymId, rows: await getProgression(ctx.env.DB, ctx.user!.id, gymId) };
      return json(body);
    },
  },
];
