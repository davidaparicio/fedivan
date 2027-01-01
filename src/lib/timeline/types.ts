// Shapes sent to the page. Rules are in specs/001-merged-timeline/data-model.md.

export type Network = 'bluesky' | 'mastodon';

export const NETWORKS: readonly Network[] = ['bluesky', 'mastodon'];
export const NETWORK_NAMES: Record<Network, string> = { bluesky: 'Bluesky', mastodon: 'Mastodon' };

export interface Entry {
  /** Unique and stable: network + identifier of the post or share. */
  key: string;
  network: Network;
  /** Decides the position (research R5). */
  sortTime: string;
  post: Post;
  sharedBy?: { author: Author; at: string };
}

export interface Post {
  id: string;
  url: string;
  author: Author;
  publishedAt: string;
  text: TextPart[];
  media: Media[];
  link?: { url: string; title: string; description: string; image?: string };
  /** `handle` is null when the network does not say who. */
  replyTo?: { handle: string | null };
  quote?: Quote | { unavailable: true };
  cover?: Cover;
  isPublic: boolean;
  /** Could not be read; the page shows a link to the original. */
  unreadable?: true;
}

export interface Quote {
  url: string;
  author: Author;
  text: TextPart[];
  media: Media[];
  cover?: Cover;
}

export interface Author {
  name: string;
  handle: string;
  avatar?: string;
}

export interface Cover {
  hides: 'all' | 'media';
  reason: string;
}

export type TextPart =
  | { type: 'text'; text: string }
  | { type: 'link' | 'mention' | 'hashtag'; text: string; url: string }
  | { type: 'emoji'; code: string; image: string }
  | { type: 'break' };

export interface Media {
  type: 'image' | 'video' | 'audio' | 'other';
  url: string;
  preview?: string;
  description?: string;
  width?: number;
  height?: number;
}

export type FailureKind =
  /** No answer in time, server error, or an answer that makes no sense. */
  | 'unreachable'
  /** Access no longer accepted. */
  | 'needs_reconnect'
  /** Too many requests. */
  | 'rate_limited';

export interface Failure {
  kind: FailureKind;
  retryAt?: string;
}

export interface Page {
  /** Newest first, in the network's own order. */
  entries: Entry[];
  /** Absent when the network has no older posts. */
  cursor?: string;
  /** The network says it is still preparing the timeline. */
  incomplete?: true;
  /** Posts that could not even be placed. */
  skipped: number;
}

/** Answer of `GET /api/timeline/{network}`. */
export type TimelineAnswer =
  | { ok: true; page: Page; receivedAt: string }
  | { ok: false; reason: 'network_failed'; failure: Failure }
  | { ok: false; reason: 'not_connected' };
