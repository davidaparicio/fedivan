# Prompt: build Fedivan from scratch

Copy everything below the line into a fresh coding-agent session in an empty directory.

---

Build **Fedivan**, a TweetDeck-style web app that merges a user's **Bluesky** and **Mastodon** home timelines into one chronological column and shows an **X (Twitter) List** in a separate embedded column. It is a single-user, self-hosted tool: one set of connected accounts per backend instance, with no user accounts or login of its own.

## Stack and layout

An npm workspaces monorepo in TypeScript (strict mode and ES modules everywhere). It runs on Node 22.12 or later (`engines`) and is pinned to Node **24.22.0** (add both `.node-version` and `.mise.toml` with `[tools] node = "24.22.0"`).

```
fedivan/
├── package.json        # workspaces: ["shared", "backend", "frontend"]
├── package-lock.json
├── .env.example
├── .gitignore
├── .node-version
├── .mise.toml
├── LICENSE             # MIT
├── README.md
├── shared/             # package "fedivan-shared": types only, consumed as TS source
│   ├── package.json
│   ├── tsconfig.json
│   └── types.ts
├── backend/            # package "fedivan-backend": Express 5 + better-sqlite3
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── index.ts
│       ├── config.ts
│       ├── db.ts
│       ├── http.ts
│       ├── text.ts
│       ├── timeline.ts
│       ├── platforms/bluesky.ts
│       ├── platforms/mastodon.ts
│       ├── platforms/x.ts
│       ├── routes/auth.ts
│       └── routes/timeline.ts
└── frontend/           # package "fedivan-frontend": Vite 8 + React 19 + Tailwind CSS v4
    ├── package.json
    ├── tsconfig.json       # references tsconfig.app.json and tsconfig.node.json
    ├── tsconfig.app.json
    ├── tsconfig.node.json
    ├── vite.config.ts
    ├── index.html
    └── src/
        ├── main.tsx
        ├── index.css       # @import "tailwindcss"; plus a pointer cursor on enabled buttons
        ├── App.tsx
        ├── api.ts
        ├── useTimeline.ts
        └── components/
            ├── Deck.tsx
            ├── MergedColumn.tsx
            ├── PostCard.tsx
            ├── XColumn.tsx
            └── ConnectPanel.tsx
```

### package.json files

Every package is private and has `"type": "module"`.

- **Root**: workspaces `["shared", "backend", "frontend"]`.
  - `dev`: `concurrently -k -n api,web -c blue,green "npm run dev -w backend" "npm run dev -w frontend"`
  - `build`: `npm run typecheck -w shared && npm run build -w backend && npm run build -w frontend`
  - devDependencies: `concurrently@^10`, `typescript@^7.1`
- **shared**: `"types": "./types.ts"` and an `exports` entry whose `types` is `./types.ts`. Its only script is `"typecheck": "tsc --noEmit"`. It emits nothing: both apps list `"fedivan-shared": "*"` in devDependencies and use `import type`.
- **backend**: scripts are `dev: tsx watch src/index.ts`, `build: tsc`, `start: node dist/index.js`.
  - dependencies: `better-sqlite3@^13`, `entities@^9`, `express@^5.3`
  - devDependencies: `@types/better-sqlite3`, `@types/express@^5`, `@types/node@^22`, `tsx`
  - tsconfig: target ES2023, module and moduleResolution NodeNext, strict, verbatimModuleSyntax, rootDir `src`, outDir `dist`, skipLibCheck
  - Import local files with `.js` extensions (e.g. `./routes/auth.js`).
- **frontend**: scripts are `dev: vite`, `build: tsc -b && vite build`, `preview: vite preview`.
  - dependencies: `react@^19.3`, `react-dom@^19.3`
  - devDependencies: `vite@^8`, `@vitejs/plugin-react@^6`, `tailwindcss@^4.3`, `@tailwindcss/vite@^4.3`, `@types/react@^19`, `@types/react-dom@^19`, `@types/node@^22`
  - tsconfig: target ES2023, module ESNext, moduleResolution bundler, jsx react-jsx, strict, noEmit
  - `vite.config.ts` uses the `react()` and `tailwindcss()` plugins. It reads `PORT` from the root `.env` with `loadEnv` and proxies `/api` to `http://127.0.0.1:{PORT}`. The dev server uses port 5173 with `strictPort`, because the OAuth flow redirects there.

Do **not** use `@atproto/api`: as of December 2026, `npm audit` flags every version because of its `zod` dependency (high severity). The app needs only a few Bluesky endpoints, so call them with `fetch`.

After installing, run `npm audit` and make sure it reports **0 vulnerabilities**. Generate `package-lock.json` with the npm that ships with the pinned Node, so that `npm install` in a fresh clone leaves it unchanged.

### Config files

`.env.example`, with a short comment above each variable:

```
PORT=3001
HOST=127.0.0.1
FRONTEND_URL=http://localhost:5173
BACKEND_URL=http://localhost:3001
DB_PATH=./fedivan.db
BLUESKY_SERVICE=https://bsky.social
```

`.gitignore` must cover `node_modules/`, `dist/`, `*.tsbuildinfo`, `.env`, `.DS_Store`, `*.db`, `*.db-*`, `*.sqlite` and `*.sqlite-*`. The database holds real tokens, and SQLite's `.db-wal` and `.db-shm` side files contain them too, so none of them may ever be committed.

## Shared types (`shared/types.ts`)

```ts
export type FeedPlatform = "bluesky" | "mastodon";
export type Platform = FeedPlatform | "x";

export interface MediaItem { type: "image" | "video"; url: string; thumbUrl?: string; alt?: string; }
export interface LinkPreview { url: string; title?: string; description?: string; image?: string; }

export interface Post {
  id: string; platform: FeedPlatform;                // id is unique within its platform
  url: string;                                       // permalink on the original site
  author: string; handle: string; avatar?: string;   // handle includes leading "@"
  text: string; media: MediaItem[]; link?: LinkPreview;   // text is plain text, never HTML
  createdAt: string;                                 // ISO date
  likeCount: number; repostCount: number; replyCount: number;
}

export type ConnectionStatus = "connected" | "not_connected" | "error" | "rate_limited";
export type XConnectionStatus = "configured" | "not_configured";

export interface PlatformStatuses {
  bluesky: ConnectionStatus; mastodon: ConnectionStatus; x: XConnectionStatus; xListUrl?: string;
  handles: Partial<Record<FeedPlatform, string>>;    // connected accounts
}
export interface TimelineResponse {
  posts: Post[]; statuses: PlatformStatuses; errors: Partial<Record<FeedPlatform, string>>;
}
export interface ApiError { error: string; }         // body of every non-2xx API response
```

## Backend

API credentials stay on the server: the frontend never receives a token, and the Bluesky password is never stored.

### `config.ts`

- Load the root `.env` with `process.loadEnvFile`. A missing file is fine, because every setting has a default (the values of `.env.example`).
- Export a `config` object with `port`, `host`, `frontendUrl`, `backendUrl`, `dbPath` and `blueskyService`. Strip trailing slashes from the URLs and resolve `DB_PATH` from the repository root.

### `db.ts`

- Create the parent directory if needed and open the better-sqlite3 database. Set the file mode to `0600` **before** `journal_mode = WAL`, so the side files inherit it.
- Create two tables: `accounts(platform TEXT PRIMARY KEY, credentials_json TEXT NOT NULL)` and `oauth_pending(state TEXT PRIMARY KEY, data_json TEXT NOT NULL, created_at INTEGER NOT NULL)`.
- Export these functions:
  - `getCredentials(platform)`, `saveCredentials(platform, credentials)` (`INSERT … ON CONFLICT DO UPDATE`) and `deleteCredentials(platform)`.
  - `replaceCredentials(platform, previous, next)` updates the row only if it still holds `previous`. A token refresh that finishes late must not bring back a disconnected account.
  - `savePendingOAuth(state, data)` and `takePendingOAuth(state)`. Taking an attempt also deletes it, and attempts expire after 10 minutes.

### `http.ts`

- `HttpError(status, message)`: an error whose message is safe to show in the UI.
- `UpstreamError(status, code, message)`: a platform answered with an error status. `code` is the `error` field of its JSON body. The message is "{host} answered with HTTP {status}", or "{host} is rate limiting requests, try again later" for a 429.
- `requestJson(url, { method, token, body })`: JSON in and out, with a Bearer token when given and a 15-second timeout. Network failures, timeouts and non-JSON answers become an `HttpError` 502 that names the host.

### `text.ts`

- `htmlToText(html)`: `<br>` and `</li>` → newline, the end of a block element → blank line, remove all other tags, then decode entities with `decodeHTML` from `entities`. Collapse three or more newlines into two, and trim.
- `webUrl(value)`: return the value only if it is an `http(s)` URL.

### `index.ts`

- Use `express.json()`, then mount `/api/auth` → auth router and `/api` → timeline router. Listen on `HOST` and `PORT`.
- Do not add CORS headers, sessions or cookies. The frontend reaches the API through Vite's proxy, and other sites must not be able to call it. The API has no login, so it binds to loopback by default.
- The error handler always answers with `ApiError`: an `HttpError` keeps its status, an `UpstreamError` becomes 502, invalid JSON becomes 400, and anything else is logged and becomes a generic 500.

### `platforms/bluesky.ts`, using plain `fetch` with no SDK

- Store `{ did, handle, accessJwt, refreshJwt, pds }`. `pds` is the account's own server: the `#atproto_pds` service in the session's `didDoc`, falling back to `BLUESKY_SERVICE`.
- `connectBluesky(identifier, appPassword)`:
  - Clean the identifier: remove whitespace and invisible formatting characters (bsky.app copies them along), drop a leading `@`, lowercase it, and add `.bsky.social` if it has neither a dot nor an `@`.
  - Call `POST {BLUESKY_SERVICE}/xrpc/com.atproto.server.createSession`, store the session, and return `{ handle, did }`.
  - A 401 becomes "Wrong handle or app password". The error code `AuthFactorTokenRequired` becomes "That is your account password. Create an app password and use it here."
- `fetchBlueskyPosts()`:
  - Call `GET {pds}/xrpc/app.bsky.feed.getTimeline?limit=50` and normalize each feed item.
  - On a 401 or the code `ExpiredToken`, call `POST {BLUESKY_SERVICE}/xrpc/com.atproto.server.refreshSession` with the refresh token, store the new session with `replaceCredentials`, and retry once.
  - If the refresh token is rejected too, fail with "session expired, disconnect and connect again in Settings".
- Normalize posts as follows:
  - `id` = post `uri`
  - `author` = displayName, falling back to handle; `handle` = `@handle`
  - `text` = `record.text`; `createdAt` = `record.createdAt`, or `indexedAt` if the former is missing, invalid or later than `indexedAt`
  - `url` = `https://bsky.app/profile/{did}/post/{rkey}`, where rkey is the last URI segment
  - counts default to 0
- Normalize embeds as follows. For `app.bsky.embed.recordWithMedia#view`, use its inner `media`.
  - `app.bsky.embed.images#view` becomes image media, with `url` = fullsize, `thumbUrl` = thumb and `alt`.
  - `app.bsky.embed.gallery#view` does the same from `items`, where the thumbnail field is `thumbnail`.
  - `app.bsky.embed.video#view` becomes video media (`url` = playlist, `thumbUrl` = thumbnail), only if it has a thumbnail.
  - `app.bsky.embed.external#view` becomes a `link` (uri, title, description, thumb).
- `disconnectBluesky()`: delete the row, then call `com.atproto.server.deleteSession` without waiting for it.
- `blueskyHandle()`: the stored handle with a leading `@`, or undefined.

### `platforms/mastodon.ts`, using plain `fetch` with no SDK

- The scopes are `read:accounts read:statuses`, and the callback is `{BACKEND_URL}/api/auth/mastodon/callback`.
- `startMastodonOAuth(instanceUrl)`:
  - Keep only the origin of the instance URL, and reject anything that isn't `http(s)`.
  - Register the app dynamically with `POST {instance}/api/v1/apps`, sending `client_name: "Fedivan"`, `redirect_uris`, `scopes` and a website URL.
  - Save `{ instance, clientId, clientSecret }` as a pending attempt under a random `state`. An account that is already connected stays untouched until the new one is approved.
  - Return `{instance}/oauth/authorize` with `response_type=code`, `client_id`, `redirect_uri`, `scope` and `state`.
- `finishMastodonOAuth(state, code)`:
  - Take the pending attempt, and fail if the state is unknown, already used or expired.
  - Call `POST {instance}/oauth/token` with `grant_type=authorization_code`, then `GET {instance}/api/v1/accounts/verify_credentials` for the handle.
  - Store the credentials together with `accessToken` and `handle`.
- `fetchMastodonPosts()`:
  - Call `GET {instance}/api/v1/timelines/home?limit=40` with a Bearer token. A 401 becomes "access was revoked, disconnect and connect again in Settings".
  - Normalize each status. Use `status.reblog ?? status` as the source. Then:
    - Media: keep images, and keep video and gifv attachments that have a preview. gifv becomes video, `thumbUrl` = `preview_url` and `alt` = `description`.
    - `card` becomes `link`.
    - `text` = `htmlToText(content)`. If there is a `spoiler_text`, put `CW: {spoiler_text}` and a blank line above it.
    - `author` = display_name, falling back to username. `handle` = `@acct`, with the instance's domain added for local accounts.
    - `url` = `url` if it is an `http(s)` URL, falling back to `{instance}/@{acct}/{id}`.
    - Counts come from `favourites_count`, `reblogs_count` and `replies_count`.
- `disconnectMastodon()`: delete the row, then call `POST {instance}/oauth/revoke` without waiting for it.
- `mastodonHandle()`: the stored handle, or undefined.

### `platforms/x.ts`

- `saveXList(input)`: accept `/i/lists/{id}` and `/{user}/lists/{slug}` URLs on x.com or twitter.com, with or without a scheme. Store them as `https://x.com/{path}` with no query string. Reject anything else with "Enter a List URL such as https://x.com/i/lists/123456".
- `xListUrl()` and `removeXList()`.

### `timeline.ts`

- Keep an in-memory cache per platform with a **60-second TTL**. Cache the promise, so concurrent requests share one call. Also remember the last posts that loaded successfully.
- `getTimeline()`:
  - Load both platforms in parallel. A failure in one never affects the other.
  - When a fetch fails, set that platform's status to `"error"` (or `"rate_limited"` for a 429), put the message in `errors[platform]` and return its last good posts.
  - Do not cache failures, except a 429: stay away from a platform that is rate limiting for the full 60 seconds.
  - Remove duplicates by platform and `id` (several people can repost the same post), and sort newest-first by `createdAt`.
- `getStatuses()`: build `PlatformStatuses` from the stored accounts without calling any platform.
- `clearCache(platform)`: forget the cached and the last good posts. Call it after every connect and disconnect, so the old account's posts vanish at once.

### `routes/auth.ts`

| Method & path | Body / query | Behavior |
|---|---|---|
| `POST /api/auth/bluesky` | `{ identifier, appPassword }` | Logs in and returns `{ ok, handle, did }`, or 401 with `{ error }` |
| `DELETE /api/auth/bluesky` | — | Disconnects |
| `POST /api/auth/mastodon/start` | `{ instanceUrl }` | Returns `{ ok, authorizeUrl }` |
| `GET /api/auth/mastodon/callback` | `?code=&state=` | Completes OAuth, then always redirects to `{FRONTEND_URL}/?mastodon=` with `connected`, `denied` (no code) or `failed` |
| `DELETE /api/auth/mastodon` | — | Disconnects |
| `POST /api/auth/x` | `{ listUrl }` | Validates and stores the List |
| `DELETE /api/auth/x` | — | Removes the List |

A missing or empty body field returns 400. Routes with nothing else to say return `{ ok: true }`.

### `routes/timeline.ts`

- `GET /api/timeline`: return `getTimeline()`.
- `GET /api/status`: return `getStatuses()`.

## Frontend

### `api.ts`

- One `request(method, path, body)` helper. On a non-OK response it throws the `error` of the body, or "The Fedivan API is not responding. Is the backend running?" if there is none.
- Export these helpers: `getTimeline`, `fetchStatus`, `connectBluesky`, `disconnectBluesky`, `startMastodonOAuth`, `disconnectMastodon`, `configureXList` and `disconnectX`.

### `useTimeline.ts`

- `useTimeline()` returns `{ data, error, refresh }`:
  - It fetches the timeline on mount, then **polls every 90 seconds** and also refreshes on window `focus`.
  - When a request fails, it keeps the last good data.
  - Only the newest request may update the state. An older one can still carry the posts of an account that was just disconnected.

### `App.tsx`

- Use a full-height flex layout (`h-dvh`) with light and dark support via Tailwind `dark:` classes.
- The header shows "Fedivan" on the left. On the right are status pills for Bluesky, Mastodon and X, plus a **Settings** button.
  - Each pill has a colored dot: green = connected, gray = not connected, red = error, yellow = rate limited.
  - The X pill also shows "(configured)" or "(not configured)".
  - The pills are hidden below the `sm` breakpoint.
- The body shows "Loading…" (pulsing) on the first load, then the `Deck`. If the first load fails it shows "Could not load timeline." with a Retry button and the reason. If a later one fails, the posts stay and a banner shows the reason with a Retry button.
- After a Mastodon login, read `?mastodon=` once and remove it from the URL. For `denied` and `failed`, show a notice that can be dismissed. Map the values to fixed messages, and never show text taken from the URL.
- Settings opens the `ConnectPanel` modal. Closing it triggers `refresh()`.

### `Deck.tsx`

- There are two possible columns: `merged` ("Merged Timeline") and `x` ("X — List").
- The visible columns and their order are saved in `localStorage` under the key `fedivan-columns` (default `["merged", "x"]`). Wrap storage access in try/catch, and ignore unknown or repeated values.
- When a column is hidden, an "Add column:" bar shows a "+ {label}" button for each hidden column.
- Each column has a header bar with ← / → buttons to reorder it (disabled at either end) and a × button to remove it.
- Columns are `w-[100vw]` with horizontal snap scrolling on mobile, and a fixed `380px` from `md` up.
- The X column shows `XColumn` when `statuses.xListUrl` is set. Otherwise it shows "No X List configured. Open settings to add one."

### `MergedColumn.tsx`

- The header holds toggle chips for Bluesky (blue-500) and Mastodon (purple-600) plus a small "Search…" input.
  - The search is case-insensitive and matches text, author or handle.
- Show each entry in `errors` as a red notice ("platform: message").
- Show posts as a scrollable list of `PostCard`s, keyed by `${platform}-${id}`.
- When there's nothing to show, display "No posts to show. Connect a platform to get started."

### `PostCard.tsx`

- The whole card is a link to `post.url` (new tab, `noopener noreferrer`).
- Layout:
  - A 40px round avatar, or the first letter of the author's name if there is none.
  - Author name, handle and a platform badge ("BSky" in blue or "Masto" in purple).
  - The text, with `whitespace-pre-wrap`.
- Text over **500 characters** (counted in code points) is truncated with "…" and a "show more" / "show less" button. The button calls `preventDefault` and `stopPropagation` so it doesn't follow the link.
- Media goes in a grid (2 columns when there's more than one item), using `thumbUrl || url` and `max-h-48 object-cover`.
- An optional link preview box shows the image, title and a 2-line-clamped description.
- The footer shows ♥ likes, ⟳ reposts, 💬 replies and a short localized date/time on the right.

### `XColumn.tsx`

- Embed the List with X's official widget:
  - Inject an `<a class="twitter-timeline" data-theme="light" data-chrome="noheader nofooter noborders" href={listUrl}>Loading X List…</a>` plus a `<script async src="https://platform.twitter.com/widgets.js">` into a ref'd container.
  - Re-run this when `listUrl` changes, and clear the container on cleanup.
  - React must render nothing inside that container, because the script rewrites it.
- If no `iframe` has appeared after **6 seconds**, show a fallback card: "X embed unavailable — this is common for logged-out browsers since 2023." with an "Open List on x.com →" button.
- The header title is "X — List", and its subtitle reads "Public posts from your List, not your Following timeline."

### `ConnectPanel.tsx`

The panel is a modal (dimmed backdrop, centered card, × or Escape to close), built on a native `<dialog>` with `showModal()`. It has one bordered section per platform. Each section shows a status badge and its inline errors.

- **🦋 Bluesky**:
  - When not connected, show a form with a handle input, an app password input (`type=password`) and a "Connect" button (shows "Connecting…" while waiting).
  - Otherwise, show the handle and "Disconnect". This includes the error and rate limited states.
- **🐘 Mastodon**:
  - When not connected, show an instance URL input. Prepend `https://` if the scheme is missing, call `startMastodonOAuth`, then set `window.location.href = authorizeUrl`. The button reads "Connect via OAuth" and shows "Redirecting…" while waiting.
  - Otherwise, show the handle and "Disconnect". This includes the error and rate limited states.
- **𝕏 X (List)**:
  - When not configured, show a short explanation (public List URL, no API key needed), a URL input with placeholder `https://x.com/i/lists/123456` and a "Save List" button.
  - When configured, show the saved URL and "Remove".

Closing the panel, and every successful change, calls `onDone()`, which closes the panel and refreshes the timeline.

## README

Cover these points:

- A one-line description and the quick start: `cp .env.example .env`, `npm install`, `npm run dev`. The frontend runs on `:5173` and the API on `:3001`.
- A table of the env variables.
- How to connect each platform:
  - Bluesky: create an app password at bsky.app/settings/app-passwords.
  - Mastodon: OAuth flow with dynamic app registration and read-only scopes.
  - X: create a public List and paste its URL; note that the embed is unreliable since 2023 and that the app has a fallback.
- The architecture tree.
- Notes: tokens are server-side only and stored unencrypted, SQLite persists accounts across restarts, its files must never be committed, the frontend polls every 90s and the server caches for 60s. Content warnings are shown as a `CW:` line, and nothing is hidden.
- MIT license, with a `LICENSE` file.

## Done when

- `npm install && npm audit` reports 0 vulnerabilities and leaves `package-lock.json` unchanged.
- `npm run build` succeeds from the root (shared typecheck, backend `tsc`, frontend `tsc -b && vite build`).
- `npm run dev` serves the app, and with no accounts connected the UI shows empty states with no errors.
- `git status` shows no `.db`, `.db-wal` or `.db-shm` files after the backend has run.
- Disconnecting an account removes its posts at once, and a connected account survives a backend restart.
- Neither the API responses nor the database ever contain the Bluesky password, and no API response contains a token.
