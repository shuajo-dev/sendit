import { authRoutes } from "./auth/routes";
import { json } from "./http";
import { attemptRoutes } from "./routes/attempts";
import { gymRoutes } from "./routes/gyms";
import { problemRoutes } from "./routes/problems";
import { progressionRoutes } from "./routes/progression";
import { sessionRoutes } from "./routes/sessions";
import type { Route } from "./http";

export const routes: Route[] = [
  { method: "GET", path: "/api/health", auth: "public", handler: async () => json({ ok: true }) },
  ...authRoutes,
  ...gymRoutes,
  ...sessionRoutes,
  ...problemRoutes,
  ...attemptRoutes,
  ...progressionRoutes,
];
