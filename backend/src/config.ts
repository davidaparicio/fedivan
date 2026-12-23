import path from "node:path";

const repoRoot = path.resolve(import.meta.dirname, "../..");

try {
  process.loadEnvFile(path.join(repoRoot, ".env"));
} catch (error) {
  // Every setting has a default, so a missing .env is fine.
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}

const env = process.env;
const port = Number(env.PORT || 3001);
const trimSlash = (url: string) => url.replace(/\/+$/, "");

export const config = {
  port,
  host: env.HOST || "127.0.0.1",
  frontendUrl: trimSlash(env.FRONTEND_URL || "http://localhost:5173"),
  backendUrl: trimSlash(env.BACKEND_URL || `http://localhost:${port}`),
  dbPath: path.resolve(repoRoot, env.DB_PATH || "./fedivan.db"),
  blueskyService: trimSlash(env.BLUESKY_SERVICE || "https://bsky.social"),
};
