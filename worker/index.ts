import { createApp } from "./app";
import { routes } from "./routes";

const app = createApp(
  // TODO(Task 5): replace the placeholder with the real Google client factory.
  { now: () => Date.now(), google: () => undefined },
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
