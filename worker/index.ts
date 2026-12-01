export default {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/health") {
      return Response.json({ ok: true });
    }
    if (pathname.startsWith("/api/")) {
      return Response.json({ error: { code: "not_found", message: "Not found" } }, { status: 404 });
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
