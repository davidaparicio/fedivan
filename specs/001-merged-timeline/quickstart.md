# Quickstart: Checking the Merged Timeline

How to prove that the feature works once it is built. So far, the automated checks, the start with Node.js
and the Mastodon part of section 1 work. Docker, Bluesky, and sections 2 and 3 describe what is still to come.

## Prerequisites

- Node.js 26 (22.17 at least), or Docker with Compose.
- For the check with real accounts: a Bluesky account, a Mastodon account, or both.

## Automated checks

No account is needed.

```bash
npm ci
npm run check        # types
npm test             # unit and integration
npm run test:e2e     # the page, with fake networks
```

All must pass. They cover:

| What | Covers |
|---|---|
| 200 or more mixed posts appear once each, in order | SC-003, FR-007 |
| 50 posts on one network and 2 on the other leave no gap | edge case, FR-011 |
| New posts wait; the reading position stays | FR-012 |
| Each network unreachable, slow, refusing access, or limiting requests | FR-017 to FR-020, SC-004 |
| Recovery puts missing posts in place and removes the notice | US2, scenario 5 |
| "ete" finds "Été"; 1,000 posts are searched in under 1 second | FR-022, SC-006 |
| No password or token left in the data directory or logs after disconnecting | SC-008, FR-005 |
| A foreign host name gets 421; a form from another site gets 403 | [routes](./contracts/http.md) |
| All four user stories at 360 pixels wide | SC-007 |

## With real accounts

### Start

```bash
docker compose up -d                              # or:
npm ci && npm run build && npm start
```

Open <http://127.0.0.1:4455> on the same machine.

### 1. Connect and read (User Story 1)

1. Connect Bluesky. Its page must ask only for reading the timeline, and you type your password there, not
   in Fedivan.
2. Connect Mastodon. Its page must ask only for reading.
3. Expect one timeline, newest first, each post marked with its network. The whole thing takes under 5
   minutes (SC-001) and the first posts show within 3 seconds (SC-002).
4. Compare the first 20 posts with each network's own following feed.
5. Click a post from each network, a shared post and a reply. Each opens in a new tab on its network.
6. Restart Fedivan. Both accounts are still connected.

### 2. Break a network (User Story 2)

1. Block the Mastodon server on the machine, for example in its hosts file, and reload.
2. Expect Bluesky posts within 5 seconds and a notice naming Mastodon within 15.
3. Unblock it and retry. Mastodon posts return in the right places and the notice goes.
4. Remove Fedivan's access in Mastodon's settings, then refresh. Expect an offer to reconnect.

### 3. Filter and search (User Stories 3 and 4)

1. Show Bluesky only, load older posts, then return to both.
2. Search for a word you can see, with and without its accents.
3. Search for nonsense. Expect "no match", how far back the search goes, and a way to clear it.

### 4. On a phone

1. Set `FEDIVAN_HOST=0.0.0.0` (with Docker, publish the port on all addresses) and restart. Anyone on your
   home network can now read your timeline.
2. Open `http://<machine address>:4455` on the phone. Repeat parts 1 to 3 without connecting again.

### 5. Disconnect

1. Disconnect both accounts.
2. Open `fedivan.json` in the data directory. No account remains.
