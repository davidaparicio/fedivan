import { deleteCredentials, getCredentials, saveCredentials } from "../db.js";
import { HttpError } from "../http.js";

// X has no free read API. We only remember which public List to embed.

const HOSTS = new Set(["x.com", "www.x.com", "mobile.x.com", "twitter.com", "www.twitter.com", "mobile.twitter.com"]);
const LIST_PATH = /^\/(i\/lists\/\d+|\w+\/lists\/[\w-]+)\/?$/;

export function xListUrl(): string | undefined {
  return getCredentials<{ listUrl: string }>("x")?.listUrl;
}

export function saveXList(input: string) {
  const withScheme = /^https?:\/\//i.test(input) ? input : `https://${input}`;
  const url = URL.canParse(withScheme) ? new URL(withScheme) : undefined;
  const path = url && HOSTS.has(url.hostname) ? LIST_PATH.exec(url.pathname)?.[1] : undefined;
  if (!path) throw new HttpError(400, "Enter a List URL such as https://x.com/i/lists/123456");
  saveCredentials("x", { listUrl: `https://x.com/${path}` });
}

export function removeXList() {
  deleteCredentials("x");
}
