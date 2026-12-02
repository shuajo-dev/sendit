import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  build: { outDir: "dist" },
  server: {
    proxy: {
      "/api": {
        target: "http://localhost:8787",
        // The worker requires Origin to match the URL it sees (:8787); the browser
        // sends the Vite origin (:5173), so rewrite it. Dev-only, never in prod.
        changeOrigin: true,
        headers: { Origin: "http://localhost:8787" },
      },
    },
  },
});
