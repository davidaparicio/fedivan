import type { LinkPreview, MediaItem, Post } from "fedivan-shared";
import { config } from "../config.js";
import { deleteCredentials, getCredentials, replaceCredentials, saveCredentials } from "../db.js";
import { HttpError, UpstreamError, requestJson } from "../http.js";
import { webUrl } from "../text.js";

// The three XRPC calls below are all Fedivan needs, so it talks to them
// directly instead of depending on @atproto/api.

/** What we store: session tokens, never the app password. */
interface Credentials {
  did: string;
  handle: string;
  accessJwt: string;
  refreshJwt: string;
  /** The account's own server, which answers its API calls. */
  pds: string;
}

interface SessionResponse {
  did: string;
  handle: string;
  accessJwt: string;
  refreshJwt: string;
  didDoc?: { service?: { id: string; serviceEndpoint: unknown }[] };
}

interface ImageView {
  thumb?: string;
  /** Gallery items use this name instead of `thumb`. */
  thumbnail?: string;
  fullsize: string;
  alt?: string;
}

interface EmbedView {
  $type?: string;
  images?: ImageView[];
  items?: ImageView[];
  playlist?: string;
  thumbnail?: string;
  alt?: string;
  external?: { uri: string; title?: string; description?: string; thumb?: string };
  media?: EmbedView;
}

interface FeedItem {
  post: {
    uri: string;
    author: { did: string; handle: string; displayName?: string; avatar?: string };
    record: { text?: string; createdAt?: string };
    embed?: EmbedView;
    likeCount?: number;
    repostCount?: number;
    replyCount?: number;
    indexedAt: string;
  };
}

function toCredentials(session: SessionResponse): Credentials {
  const pds = session.didDoc?.service?.find((s) => s.id.endsWith("#atproto_pds"))?.serviceEndpoint;
  return {
    did: session.did,
    handle: session.handle,
    accessJwt: session.accessJwt,
    refreshJwt: session.refreshJwt,
    pds: typeof pds === "string" ? pds : config.blueskyService,
  };
}

/** Accepts "@Name", "name" or "name.bsky.social", plus the invisible characters bsky.app copies. */
function normalizeIdentifier(input: string): string {
  const identifier = input
    .replace(/[\p{Cf}\s]/gu, "")
    .replace(/^@/, "")
    .toLowerCase();
  return /[.@]/.test(identifier) ? identifier : `${identifier}.bsky.social`;
}

export function blueskyHandle(): string | undefined {
  const credentials = getCredentials<Credentials>("bluesky");
  return credentials && `@${credentials.handle}`;
}

export async function connectBluesky(
  identifier: string,
  appPassword: string,
): Promise<{ handle: string; did: string }> {
  try {
    const session = await requestJson<SessionResponse>(
      `${config.blueskyService}/xrpc/com.atproto.server.createSession`,
      {
        method: "POST",
        body: { identifier: normalizeIdentifier(identifier), password: appPassword.trim() },
      },
    );
    saveCredentials("bluesky", toCredentials(session));
    return { handle: session.handle, did: session.did };
  } catch (error) {
    if (!(error instanceof UpstreamError)) throw error;
    if (error.code === "AuthFactorTokenRequired") {
      throw new HttpError(401, "That is your account password. Create an app password and use it here.");
    }
    if (error.status === 401) throw new HttpError(401, "Wrong handle or app password");
    throw error;
  }
}

export function disconnectBluesky() {
  const credentials = getCredentials<Credentials>("bluesky");
  deleteCredentials("bluesky");
  if (!credentials) return;
  // Best effort, and not worth waiting for: also end the session on Bluesky's side.
  requestJson(`${config.blueskyService}/xrpc/com.atproto.server.deleteSession`, {
    method: "POST",
    token: credentials.refreshJwt,
  }).catch(() => {});
}

export async function fetchBlueskyPosts(): Promise<Post[]> {
  const credentials = getCredentials<Credentials>("bluesky");
  if (!credentials) return [];
  try {
    return await fetchTimeline(credentials);
  } catch (error) {
    if (!isExpired(error)) throw error;
    return fetchTimeline(await refresh(credentials));
  }
}

function isExpired(error: unknown): boolean {
  return error instanceof UpstreamError && (error.status === 401 || error.code === "ExpiredToken");
}

async function refresh(credentials: Credentials): Promise<Credentials> {
  try {
    const session = await requestJson<SessionResponse>(
      `${config.blueskyService}/xrpc/com.atproto.server.refreshSession`,
      { method: "POST", token: credentials.refreshJwt },
    );
    const next = toCredentials(session);
    replaceCredentials("bluesky", credentials, next);
    return next;
  } catch (error) {
    if (isExpired(error) || (error instanceof UpstreamError && error.code === "InvalidToken")) {
      throw new HttpError(401, "session expired, disconnect and connect again in Settings");
    }
    throw error;
  }
}

async function fetchTimeline({ pds, accessJwt }: Credentials): Promise<Post[]> {
  const { feed } = await requestJson<{ feed: FeedItem[] }>(
    `${pds}/xrpc/app.bsky.feed.getTimeline?limit=50`,
    { token: accessJwt },
  );
  return feed.map(toPost);
}

function toPost({ post }: FeedItem): Post {
  const { author, record } = post;
  const rkey = post.uri.split("/").pop();
  // A quote with media nests the media one level down.
  const embed = post.embed?.media ?? post.embed;
  return {
    id: post.uri,
    platform: "bluesky",
    url: `https://bsky.app/profile/${author.did}/post/${rkey}`,
    author: author.displayName || author.handle,
    handle: `@${author.handle}`,
    avatar: webUrl(author.avatar),
    text: record.text ?? "",
    media: toMedia(embed),
    link: toLink(embed),
    createdAt: toCreatedAt(record.createdAt, post.indexedAt),
    likeCount: post.likeCount ?? 0,
    repostCount: post.repostCount ?? 0,
    replyCount: post.replyCount ?? 0,
  };
}

/** `createdAt` is set by the author's client: ignore it if invalid or in the future. */
function toCreatedAt(createdAt: string | undefined, indexedAt: string): string {
  return createdAt && Date.parse(createdAt) <= Date.parse(indexedAt) ? createdAt : indexedAt;
}

function toMedia(embed: EmbedView | undefined): MediaItem[] {
  switch (embed?.$type) {
    case "app.bsky.embed.images#view":
    case "app.bsky.embed.gallery#view":
      return (embed.images ?? embed.items ?? [])
        .filter((image) => image.fullsize)
        .map((image) => ({
          type: "image",
          url: image.fullsize,
          thumbUrl: image.thumb ?? image.thumbnail,
          alt: image.alt || undefined,
        }));
    case "app.bsky.embed.video#view":
      // Without a thumbnail there is nothing the card could show.
      return embed.playlist && embed.thumbnail
        ? [{ type: "video", url: embed.playlist, thumbUrl: embed.thumbnail, alt: embed.alt || undefined }]
        : [];
    default:
      return [];
  }
}

function toLink(embed: EmbedView | undefined): LinkPreview | undefined {
  const external = embed?.external;
  if (!external) return undefined;
  return {
    url: external.uri,
    title: external.title || undefined,
    description: external.description || undefined,
    image: webUrl(external.thumb),
  };
}
