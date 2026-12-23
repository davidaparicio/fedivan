import type { FeedPlatform, PlatformStatus, Post, TimelineResponse } from "fedivan-shared";
import { HttpError, UpstreamError } from "./http.js";
import { blueskyHandle, fetchBlueskyPosts } from "./platforms/bluesky.js";
import { fetchMastodonPosts, mastodonHandle } from "./platforms/mastodon.js";
import { xListUrl } from "./platforms/x.js";

const CACHE_TTL_MS = 60_000;

interface CacheEntry {
  expiresAt: number;
  /** Shared by concurrent requests, so a platform is only called once. */
  posts: Promise<Post[]>;
}

interface Feed {
  handle: () => string | undefined;
  fetch: () => Promise<Post[]>;
  cache?: CacheEntry;
  /** Shown next to the error when a later fetch fails. */
  lastGood: Post[];
}

const feeds: Record<FeedPlatform, Feed> = {
  bluesky: { handle: blueskyHandle, fetch: fetchBlueskyPosts, lastGood: [] },
  mastodon: { handle: mastodonHandle, fetch: fetchMastodonPosts, lastGood: [] },
};

/** Call after connecting or disconnecting, so the old account's posts vanish at once. */
export function clearCache(platform: FeedPlatform) {
  feeds[platform].cache = undefined;
  feeds[platform].lastGood = [];
}

function cachedPosts(feed: Feed): CacheEntry {
  if (!feed.cache || feed.cache.expiresAt <= Date.now()) {
    feed.cache = { expiresAt: Date.now() + CACHE_TTL_MS, posts: feed.fetch() };
  }
  return feed.cache;
}

interface FeedResult {
  status: PlatformStatus;
  posts: Post[];
  error?: string;
}

async function loadFeed(platform: FeedPlatform): Promise<FeedResult> {
  const feed = feeds[platform];
  const handle = feed.handle();
  if (!handle) return { status: { status: "not_connected" }, posts: [] };

  const entry = cachedPosts(feed);
  try {
    const posts = await entry.posts;
    if (feed.cache === entry) feed.lastGood = posts;
    return { status: { status: "connected", handle }, posts };
  } catch (error) {
    // Do not cache failures: the next poll should try again.
    if (feed.cache === entry) feed.cache = undefined;
    return { status: { status: "error", handle }, posts: feed.lastGood, error: describe(error) };
  }
}

function describe(error: unknown): string {
  if (error instanceof HttpError || error instanceof UpstreamError) return error.message;
  console.error(error);
  return "unexpected error, see the server log";
}

export async function getTimeline(): Promise<TimelineResponse> {
  const [bluesky, mastodon] = await Promise.all([loadFeed("bluesky"), loadFeed("mastodon")]);

  // The same post shows up several times when several people repost it.
  const unique = new Map<string, Post>();
  for (const post of [...bluesky.posts, ...mastodon.posts]) {
    unique.set(`${post.platform}-${post.id}`, post);
  }

  return {
    posts: [...unique.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    statuses: { bluesky: bluesky.status, mastodon: mastodon.status },
    xListUrl: xListUrl(),
    errors: {
      ...(bluesky.error && { bluesky: bluesky.error }),
      ...(mastodon.error && { mastodon: mastodon.error }),
    },
  };
}
