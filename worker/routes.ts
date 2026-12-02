import { authRoutes } from "./auth/routes";
import { json } from "./http";
import type { Route } from "./http";

export const routes: Route[] = [
  { method: "GET", path: "/api/health", auth: "public", handler: async () => json({ ok: true }) },
  ...authRoutes,
];
