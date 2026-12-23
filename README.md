# Fedivan

A TweetDeck-style reader that merges your **Bluesky** and **Mastodon** home timelines into one column, next to an embedded **X** List.

## Quick start

Requires Node.js 22.12 or later. [mise](https://mise.jdx.dev) picks the tested version, 24.22.0, from `.mise.toml`.

```bash
cp .env.example .env
npm install
npm run dev
```

Open <http://localhost:5173>. The API runs on <http://localhost:3001>.

## Configuration

Every variable is optional and lives in `.env`.

| Variable          | Default                 | Description                                                               |
| ----------------- | ----------------------- | ------------------------------------------------------------------------- |
| `PORT`            | `3001`                  | Port of the API. The Vite dev server follows it.                          |
| `HOST`            | `127.0.0.1`             | Interface the API binds to. The API has no login: keep it on loopback.    |
| `FRONTEND_URL`    | `http://localhost:5173` | Where the browser returns after the Mastodon OAuth flow.                  |
| `BACKEND_URL`     | `http://localhost:3001` | Base URL of the API, used for the OAuth callback. Update it with `PORT`.  |
| `DB_PATH`         | `./fedivan.db`          | SQLite file, relative to the repository root.                             |
| `BLUESKY_SERVICE` | `https://bsky.social`   | Bluesky server to sign in to. Change it only if you use your own PDS.     |

## Connecting platforms

Open **Settings** in the app.

### 🦋 Bluesky

1. Create an app password at [bsky.app/settings/app-passwords](https://bsky.app/settings/app-passwords). Do not use your account password.
2. Enter your handle and the app password.

The app password is exchanged for a session and then forgotten. Only the session tokens are stored.

### 🐘 Mastodon

1. Enter your instance, for example `mastodon.social`.
2. Approve Fedivan on your instance, which then sends you back.

There is no app to register by hand: Fedivan registers itself on the instance. It asks for read-only access (`read:accounts read:statuses`).

### 𝕏 X

1. On X, create a **public** List with the accounts you want to follow.
2. Paste its URL, for example `https://x.com/i/lists/123456`.

No API key is needed: the column uses X's official embed. That embed has been unreliable since 2023, above all in logged-out browsers. If nothing has loaded after 6 seconds, Fedivan shows a link to the List on x.com instead.

## Architecture

```
fedivan/
├── PROMPT.md                  # The spec: rebuilds the app from scratch
├── shared/types.ts            # Types of the API, used by both sides
├── backend/src/               # Express 5 + better-sqlite3
│   ├── index.ts               # App setup and error handling
│   ├── config.ts              # Reads .env
│   ├── db.ts                  # Accounts and pending OAuth attempts
│   ├── http.ts                # JSON client for the platform APIs
│   ├── text.ts                # Mastodon HTML to plain text
│   ├── timeline.ts            # Merge, sort, 60s cache, per-platform errors
│   ├── platforms/             # bluesky.ts, mastodon.ts, x.ts
│   └── routes/                # /api/auth/*, /api/timeline, /api/status
└── frontend/src/              # React 19 + Vite + Tailwind CSS 4
    ├── App.tsx                # Header, notices, settings panel
    ├── api.ts                 # Calls to the backend
    ├── useTimeline.ts         # Polling
    └── components/
        ├── Deck.tsx           # Columns: reorder, remove, add back
        ├── MergedColumn.tsx   # Filters, search and the post list
        ├── PostCard.tsx
        ├── XColumn.tsx        # X embed and its fallback
        └── ConnectPanel.tsx   # Connect and disconnect accounts
```

`npm run build` type-checks and builds all three packages.

## Notes

- **Tokens stay on the server.** The browser never receives them.
- **Accounts survive restarts.** They are kept in SQLite, unencrypted, in a file only your user can read. The `.db`, `.db-wal` and `.db-shm` files all hold tokens: they are git-ignored and must never be committed or shared.
- The frontend polls every 90 seconds and when its window regains focus. The server caches each platform for 60 seconds.
- If one platform fails, the other keeps working and the error is shown above the posts. In the header, its dot turns red, or yellow if the platform is rate limiting Fedivan.
- A Mastodon content warning is shown as a `CW:` line above the text. The text and media are not hidden.

## License

[MIT](LICENSE)
