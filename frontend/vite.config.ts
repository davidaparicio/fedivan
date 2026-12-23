import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  // Same .env as the backend, so changing PORT there is enough.
  const env = loadEnv(mode, path.resolve(import.meta.dirname, ".."), "");
  return {
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
      // The OAuth flow redirects to FRONTEND_URL, so never drift to another port.
      strictPort: true,
      proxy: { "/api": `http://127.0.0.1:${env.PORT || 3001}` },
    },
  };
});
