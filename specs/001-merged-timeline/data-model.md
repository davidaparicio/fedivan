# Data Model: Merged Timeline

Types are written in TypeScript notation. Times are ISO 8601 text in UTC; the page shows them in the
reader's time zone (FR-010).

## Stored on disk

`fedivan.json`, the only file. See [storage](./research.md#r2-storage).

```ts
type Network = 'bluesky' | 'mastodon';

interface StoredFile {
  version: 1;
  accounts: { bluesky?: BlueskyAccount; mastodon?: MastodonAccount }; // one per network (FR-001)
  pending: PendingConnection[];
}

interface BlueskyAccount {
  did: string;                 // permanent account identifier
  handle: string;              // for display
  scope: string;               // permission granted, needed to resume
  broadAccess: boolean;        // true if the server did not offer read-only access
  state: 'connected' | 'needs_reconnect';
  session: unknown | null;     // SECRET, owned by the Bluesky library
}

interface MastodonAccount {
  server: string;              // host name, such as mastodon.social
  acct: string;
  accountId: string;
  scope: string;
  state: 'connected' | 'needs_reconnect';
  client: { id: string; secret: string } | null;  // SECRET
  token: string | null;                           // SECRET
}

interface PendingConnection {
  key: string;                 // random value checked on return
  network: Network;
  createdAt: string;
  data: unknown;               // SECRET
}
```

Rules:

- No field may hold a password.
- Pending connections are removed when used, and after one hour in any case.
- Fields marked SECRET never leave `src/lib/server` and are never logged.
- An unreadable file stops the start with a clear message. It is never replaced silently.

### Account states

| From | Event | To |
|---|---|---|
| none | sign-in completed | `connected` |
| `connected` | the network refuses the access | `needs_reconnect`; the secrets are erased |
| `needs_reconnect` | the reader signs in again with the same account | `connected` |
| any | the reader disconnects | none; everything about the account is erased |

A timeout or a server error never changes the state. Disconnecting erases the local data even when the
network cannot be told. Signing in with a different account replaces the first one and its posts.

## Sent to the page

```ts
interface Entry {
  key: string;                 // unique and stable: network + identifier of the post or share
  network: Network;
  sortTime: string;            // decides the position (research R5)
  post: Post;
  sharedBy?: { author: Author; at: string };
}

interface Post {
  id: string;
  url: string;                 // where a click leads
  author: Author;
  publishedAt: string;
  text: TextPart[];
  media: Media[];
  link?: { url: string; title: string; description: string; image?: string };
  replyTo?: { handle: string | null };   // null when the network does not say who
  quote?: { url: string; author: Author; text: TextPart[]; media: Media[]; cover?: Cover } | { unavailable: true };
  cover?: Cover;
  isPublic: boolean;
  unreadable?: true;           // could not be read; the page shows a link to the original
}

interface Author { name: string; handle: string; avatar?: string }

interface Cover { hides: 'all' | 'media'; reason: string }

type TextPart =
  | { type: 'text'; text: string }
  | { type: 'link' | 'mention' | 'hashtag'; text: string; url: string }
  | { type: 'emoji'; code: string; image: string }
  | { type: 'break' };

interface Media {
  type: 'image' | 'video' | 'audio' | 'other';
  url: string;
  preview?: string;
  description?: string;
  width?: number;
  height?: number;
}
```

Rules:

- Every `url` and `image` must be `https`. Anything else becomes plain text.
- A Mastodon content warning gives `hides: 'all'`; sensitive media alone gives `hides: 'media'`.
- `isPublic` is false for Mastodon posts limited to followers or to people mentioned.
- A post that cannot be read keeps its place with `unreadable`. If even its identifier or time is missing,
  it is counted in the page's `skipped` number and the notice says so.

### Status of one network

```ts
type FailureKind =
  | 'unreachable'      // no answer in time, server error, or an answer that makes no sense
  | 'needs_reconnect'  // access no longer accepted
  | 'rate_limited';    // too many requests

interface Failure { kind: FailureKind; retryAt?: string }
```

## Timeline state in the page

Kept in memory and lost on reload. It lives in `src/lib/timeline`, as functions that take a state and an
event and return a new state.

Per network:

| Field | Meaning |
|---|---|
| `phase` | `loading`, `ready`, `slow`, `failed` or `catching_up` |
| `failure` | why, when `failed` |
| `lastSuccess` | time of the last good answer (FR-018) |
| `cursor` | where older posts continue; none once `exhausted` |
| `reached` | the oldest entry loaded in one unbroken run |

For the timeline:

| Field | Meaning |
|---|---|
| `entries` | every loaded entry, by `key`. Receiving one again updates its content, not its position |
| `floor` | the last entry shown. It only moves down |
| `waiting` | keys of posts found but not yet shown |
| `filter`, `query` | what the reader chose |

### Rules

1. **Order**: `sortTime` descending, then `network`, then `key`.
2. **Floor**: the highest `reached` among networks that are `ready` and not `exhausted`, but never higher
   than before. Without such a network, everything loaded is shown. While a network is still `loading`,
   nothing is shown yet; this lasts 2 seconds at most.
3. **Shown**: entries at or above the floor that are not in `waiting`.
4. **Older page**: an entry that would land above one already shown goes to `waiting`.
5. **Refresh**: new entries go to `waiting`, and are counted only once the refresh has reached known
   entries. If it cannot, "show new posts" restarts the timeline.
6. **Catching up**: a network that answers after being `slow` or `failed` loads until it reaches the
   floor. Its entries go straight into place and the page keeps the reader's position, except those newer
   than the newest post shown, which go to `waiting`. The notice stays until this is done.
7. **Disconnect**: the network's entries and state are removed. Another open tab does the same when the
   server tells it that the account is gone.

### Phases

| From | Event | To |
|---|---|---|
| `loading` | answer | `ready` |
| `loading` | 2 seconds without an answer | `slow` |
| `ready` | a request takes over 2 seconds | `slow` |
| any | failure | `failed` |
| `slow`, `failed` | answer | `catching_up` |
| `catching_up` | floor reached | `ready` |

### Filter and search

The searchable text is the post's text, warning, media descriptions, author, and the person who shared it.
It is prepared once per entry: decomposed (NFD), accents removed, lower case. The query is treated the same
way and matched as one phrase. Filter and search apply to shown entries only.

With a filter or search on, "load older" continues until at least one more match appears, or 5 pages per
network have been read.

### What an empty list means (FR-020)

Checked in this order:

1. No account is connected: invite to connect.
2. A network that the filter includes is loading: say so.
3. A network that the filter includes has failed: name it.
4. A search is active: no match, with how far back it looked.
5. Otherwise: nothing to show.
