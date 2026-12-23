export type FeedPlatform = "bluesky" | "mastodon";
export type Platform = FeedPlatform | "x";

export interface MediaItem {
  type: "image" | "video";
  url: string;
  thumbUrl?: string;
  alt?: string;
}

export interface LinkPreview {
  url: string;
  title?: string;
  description?: string;
  image?: string;
}

/** A post from any platform, normalized by the backend. */
export interface Post {
  /** Unique within its platform. */
  id: string;
  platform: FeedPlatform;
  url: string;
  author: string;
  /** Includes the leading "@". */
  handle: string;
  avatar?: string;
  /** Plain text, never HTML. */
  text: string;
  media: MediaItem[];
  link?: LinkPreview;
  /** ISO 8601. */
  createdAt: string;
  likeCount: number;
  repostCount: number;
  replyCount: number;
}

export type ConnectionStatus = "connected" | "not_connected" | "error" | "rate_limited";
export type XConnectionStatus = "configured" | "not_configured";

export interface PlatformStatuses {
  bluesky: ConnectionStatus;
  mastodon: ConnectionStatus;
  x: XConnectionStatus;
  /** URL of the X List to embed, if one is configured. */
  xListUrl?: string;
  /** Handles of the connected accounts. */
  handles: Partial<Record<FeedPlatform, string>>;
}

export interface TimelineResponse {
  /** Newest first. */
  posts: Post[];
  statuses: PlatformStatuses;
  /** One message per platform that failed. The others still return posts. */
  errors: Partial<Record<FeedPlatform, string>>;
}

/** Body of every non-2xx API response. */
export interface ApiError {
  error: string;
}
