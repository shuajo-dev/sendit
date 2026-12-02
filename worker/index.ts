import { Google } from "arctic";
import { createApp } from "./app";
import { routes } from "./routes";

const app = createApp(
  {
    now: () => Date.now(),
    google: (env) => new Google(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, env.GOOGLE_REDIRECT_URI),
  },
  routes,
);

export default {
  async fetch(request, env): Promise<Response> {
    if (new URL(request.url).pathname.startsWith("/api/")) {
      return app.fetch(request, env);
    }
    return env.ASSETS.fetch(request);
  },
  async scheduled(_controller, env): Promise<void> {
    await app.scheduled(env);
  },
} satisfies ExportedHandler<Env>;
