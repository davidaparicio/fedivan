import { randomBytes } from "node:crypto";
import type { MediaItem, Post } from "fedivan-shared";
import { config } from "../config.js";
import {
  deleteCredentials,
  getCredentials,
  saveCredentials,
  savePendingOAuth,
  takePendingOAuth,
} from "../db.js";
import { HttpError, UpstreamError, requestJson } from "../http.js";
import { htmlToText, webUrl } from "../text.js";

/** Read-only, and only what the home timeline and the account name need. */
const SCOPES = "read:accounts read:statuses";
const REDIRECT_URI = `${config.backendUrl}/api/auth/mastodon/callback`;

interface AppRegistration {
  /** Origin of the instance, e.g. "https://mastodon.social". */
  instance: string;
  clientId: string;
  clientSecret: string;
}

interface Credentials extends AppRegistration {
  accessToken: string;
  handle: string;
}

interface Account {
  username: string;
  acct: string;
  display_name: string;
  avatar: string;
}

interface Status {
  id: string;
  url: string | null;
  created_at: string;
  account: Account;
  content: string;
  spoiler_text: string;
  media_attachments: {
    type: string;
    url: string | null;
    preview_url: string | null;
    description: string | null;
  }[];
  card: { url: string; title: string; description: string; image: string | null } | null;
  favourites_count: number;
  reblogs_count: number;
  replies_count: number;
  reblog: Status | null;
}

function parseInstance(input: string): string {
  try {
    const url = new URL(input);
    if (url.protocol === "https:" || url.protocol === "http:") return url.origin;
  } catch {
    // Handled below.
  }
  throw new HttpError(400, "Enter an instance URL such as https://mastodon.social");
}

/** Local accounts have no domain in `acct`, so add the instance's. */
function fullHandle(acct: string, instance: string): string {
  return acct.includes("@") ? `@${acct}` : `@${acct}@${new URL(instance).host}`;
}

export function mastodonHandle(): string | undefined {
  return getCredentials<Credentials>("mastodon")?.handle;
}

/** Registers Fedivan on the instance and returns the page where the user approves it. */
export async function startMastodonOAuth(instanceUrl: string): Promise<string> {
  const instance = parseInstance(instanceUrl);
  const app = await requestJson<{ client_id: string; client_secret: string } | undefined>(
    `${instance}/api/v1/apps`,
    {
      method: "POST",
      body: {
        client_name: "Fedivan",
        redirect_uris: REDIRECT_URI,
        scopes: SCOPES,
        website: "https://github.com/davidaparicio/fedivan",
      },
    },
  );
  if (!app?.client_id) throw new HttpError(502, `${instance} does not look like a Mastodon instance`);

  const state = randomBytes(32).toString("base64url");
  const registration: AppRegistration = {
    instance,
    clientId: app.client_id,
    clientSecret: app.client_secret,
  };
  savePendingOAuth(state, registration);

  const params = new URLSearchParams({
    response_type: "code",
    client_id: app.client_id,
    redirect_uri: REDIRECT_URI,
    scope: SCOPES,
    state,
  });
  return `${instance}/oauth/authorize?${params}`;
}

export async function finishMastodonOAuth(state: string, code: string) {
  const app = takePendingOAuth<AppRegistration>(state);
  if (!app) throw new HttpError(400, "Unknown or expired OAuth state");

  const { access_token: accessToken } = await requestJson<{ access_token: string }>(
    `${app.instance}/oauth/token`,
    {
      method: "POST",
      body: {
        grant_type: "authorization_code",
        code,
        client_id: app.clientId,
        client_secret: app.clientSecret,
        redirect_uri: REDIRECT_URI,
        scope: SCOPES,
      },
    },
  );
  const account = await requestJson<Account>(`${app.instance}/api/v1/accounts/verify_credentials`, {
    token: accessToken,
  });
  const credentials: Credentials = {
    ...app,
    accessToken,
    handle: fullHandle(account.acct, app.instance),
  };
  saveCredentials("mastodon", credentials);
}

export function disconnectMastodon() {
  const credentials = getCredentials<Credentials>("mastodon");
  deleteCredentials("mastodon");
  if (!credentials) return;
  // Best effort, and not worth waiting for: also revoke the token on the instance.
  requestJson(`${credentials.instance}/oauth/revoke`, {
    method: "POST",
    body: {
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
      token: credentials.accessToken,
    },
  }).catch(() => {});
}

export async function fetchMastodonPosts(): Promise<Post[]> {
  const credentials = getCredentials<Credentials>("mastodon");
  if (!credentials) return [];
  try {
    const statuses = await requestJson<Status[]>(
      `${credentials.instance}/api/v1/timelines/home?limit=40`,
      { token: credentials.accessToken },
    );
    return statuses.map((status) => toPost(status.reblog ?? status, credentials.instance));
  } catch (error) {
    if (error instanceof UpstreamError && error.status === 401) {
      throw new HttpError(401, "access was revoked, disconnect and connect again in Settings");
    }
    throw error;
  }
}

function toPost(status: Status, instance: string): Post {
  const { account, card } = status;
  const text = htmlToText(status.content);
  return {
    id: status.id,
    platform: "mastodon",
    url: webUrl(status.url) ?? `${instance}/@${account.acct}/${status.id}`,
    author: account.display_name || account.username,
    handle: fullHandle(account.acct, instance),
    avatar: webUrl(account.avatar),
    text: status.spoiler_text ? `CW: ${status.spoiler_text}\n\n${text}`.trim() : text,
    media: status.media_attachments.flatMap(toMedia),
    link: card
      ? {
          url: card.url,
          title: card.title || undefined,
          description: card.description || undefined,
          image: webUrl(card.image),
        }
      : undefined,
    createdAt: status.created_at,
    likeCount: status.favourites_count,
    repostCount: status.reblogs_count,
    replyCount: status.replies_count,
  };
}

function toMedia(attachment: Status["media_attachments"][number]): MediaItem[] {
  const url = webUrl(attachment.url);
  const thumbUrl = webUrl(attachment.preview_url);
  const alt = attachment.description || undefined;
  if (attachment.type === "image" && url) return [{ type: "image", url, thumbUrl, alt }];
  // Without a preview there is nothing the card could show for a video.
  if ((attachment.type === "video" || attachment.type === "gifv") && url && thumbUrl) {
    return [{ type: "video", url, thumbUrl, alt }];
  }
  return [];
}
