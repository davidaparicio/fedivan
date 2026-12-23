import { Router, type Request } from "express";
import { config } from "../config.js";
import { HttpError } from "../http.js";
import { connectBluesky, disconnectBluesky } from "../platforms/bluesky.js";
import { disconnectMastodon, finishMastodonOAuth, startMastodonOAuth } from "../platforms/mastodon.js";
import { removeXList, saveXList } from "../platforms/x.js";
import { clearCache } from "../timeline.js";

export const authRouter = Router();

function requireField(req: Request, name: string): string {
  const value: unknown = req.body?.[name];
  if (typeof value !== "string" || !value.trim()) throw new HttpError(400, `${name} is required`);
  return value.trim();
}

authRouter.post("/bluesky", async (req, res) => {
  const account = await connectBluesky(
    requireField(req, "identifier"),
    requireField(req, "appPassword"),
  );
  clearCache("bluesky");
  res.json({ ok: true, ...account });
});

authRouter.delete("/bluesky", (_req, res) => {
  disconnectBluesky();
  clearCache("bluesky");
  res.json({ ok: true });
});

authRouter.post("/mastodon/start", async (req, res) => {
  const authorizeUrl = await startMastodonOAuth(requireField(req, "instanceUrl"));
  res.json({ ok: true, authorizeUrl });
});

// The instance sends the browser here, so answer with a redirect, not JSON.
authRouter.get("/mastodon/callback", async (req, res) => {
  const { code, state } = req.query;
  let result = "denied";
  if (typeof code === "string" && typeof state === "string") {
    try {
      await finishMastodonOAuth(state, code);
      clearCache("mastodon");
      result = "connected";
    } catch (error) {
      console.error("Mastodon OAuth callback failed:", (error as Error).message);
      result = "failed";
    }
  }
  res.redirect(`${config.frontendUrl}/?mastodon=${result}`);
});

authRouter.delete("/mastodon", (_req, res) => {
  disconnectMastodon();
  clearCache("mastodon");
  res.json({ ok: true });
});

authRouter.post("/x", (req, res) => {
  saveXList(requireField(req, "listUrl"));
  res.json({ ok: true });
});

authRouter.delete("/x", (_req, res) => {
  removeXList();
  res.json({ ok: true });
});
