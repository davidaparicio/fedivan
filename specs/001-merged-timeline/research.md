# Research: Merged Timeline

**Date**: 2026-12-31. Language and framework were settled before this plan, in the
[language and framework study](https://claude.ai/artifact/L1uPKg4CWRmQ7vEjAnuTwz): TypeScript with
SvelteKit, as one Node.js server. This file settles the rest.

"Tried" means it was run for this plan in a throwaway project. No real account was used.

## R1. Versions

**Decision**: pin these exact versions, read from the npm registry on 2026-12-31.

| Package | Version | Role |
|---|---|---|
| `@sveltejs/kit` | 3.7.0 | page and server |
| `@sveltejs/adapter-node` | 6.0.8 | builds the Node.js server |
| `svelte` / `@sveltejs/vite-plugin-svelte` / `vite` | 5.64.0 / 7.4.0 / 8.4.6 | page and build |
| `typescript` / `svelte-check` / `@sveltejs/ts-content-mapper` | 7.1.2 / 4.8.2 / 0.2.2 | type checks |
| `@atproto/oauth-client-node` | 0.7.0 | Bluesky sign-in |
| `@atproto/api` | 0.35.1 | Bluesky types, development only |
| `htmlparser2` | 12.0.0 | reads Mastodon's HTML |
| `hls.js` | 1.7.5 | Bluesky video where the browser cannot play it alone |
| `vitest` / `@playwright/test` | 5.1.2 / 1.66.1 | tests |

**Rationale**: they install together and a small SvelteKit project builds with them (tried). With
TypeScript 7, `svelte-check` refuses to check Svelte files without `@sveltejs/ts-content-mapper` (tried).

**Node.js**: version 26 has been the long-term release [since October 2026](https://github.com/nodejs/Release/blob/main/schedule.json).
SvelteKit 3.7 needs at least 22.17.

## R2. Storage

**Decision**: one JSON file, replaced whole at each change (write a temporary file, flush it, rename
it). The directory has mode `0700` and the file `0600`. Posts are never stored.

**Rationale**: there are at most two accounts and a few sign-ins in progress, and nothing to query. A
replaced file no longer contains what was removed, which makes SC-008 easy to meet and to test.

**Alternatives considered**:

- *SQLite*, suggested by the study. It would work, but costs more than it brings for two records. With
  write-ahead logging, a deleted token was still readable in the log file; it took
  `secure_delete` and another journal mode to remove it (tried). Node.js 26 also still labels its
  built-in module a [release candidate](https://github.com/nodejs/node/blob/v26.x/doc/api/sqlite.md).
  Reconsider it if a later feature needs to keep many records. Only `store.ts` would change.
- *Encrypting the file*: the key would have to sit on the same machine for Fedivan to start alone.
- *Storing posts*: the spec excludes an archive, and it would leave more to erase on disconnect.

## R3. Bluesky access

**Decision**: sign in with OAuth as a local client, asking for `atproto` and
`rpc:app.bsky.feed.getTimeline?aud=did:web:api.bsky.app%23bsky_appview`. Call that one endpoint through
the signed-in session.

**Rationale**:

- The reader types their password on Bluesky's page, so Fedivan never handles it (FR-005).
- Bluesky's [`authViewAll`](https://github.com/bluesky-social/atproto/blob/main/packages/api/lexicons/app/bsky/authViewAll.json)
  set is labelled read-only but includes `app.bsky.notification.updateSeen`, which marks notifications as
  seen. It also covers preferences, notifications and bookmarks. The constitution asks for read-only
  access and nothing broader.
- The library accepts the single permission. Bluesky's own permission code allows the timeline with it,
  and refuses `updateSeen`, `getPreferences` and creating a post (tried).
- Bluesky's server checks [exactly this permission](https://github.com/bluesky-social/atproto/blob/main/packages/pds/src/api/app/bsky/feed/getTimeline.ts)
  for the timeline.

**Still to prove**: a real sign-in. It is the first step of the build order. The fallback is `authViewAll`.

**When a server refuses the permission**: Fedivan says that only broad access, including posting, is
available there. It asks for `transition:generic` only after the reader agrees. The permission used is
stored with the account, because it is part of the local client's identity.

**Limits that come with a local client** ([specification](https://atproto.com/specs/auth)):

- The connection lasts at most two weeks.
- The return address must be `127.0.0.1` or `[::1]`, so connecting happens on that machine. The port may
  vary. On a machine without a screen, `ssh -L 4455:127.0.0.1:4455 machine` makes it work from another
  computer.

**Alternatives considered**: *app passwords* give write access and make Fedivan handle a password.
*A public HTTPS address with a private key* gives longer connections but asks the reader for a domain. It
can be added later as an option.

## R4. Mastodon access

**Decision**: register Fedivan on the reader's server when they connect (`POST /api/v1/apps`), then use
the usual OAuth sign-in with PKCE. Ask for `read:statuses` and `profile`. If the server does not list
`profile` in its [published settings](https://docs.joinmastodon.org/methods/oauth/), ask for
`read:accounts` instead. Use `fetch` directly.

**Rationale**: `read:statuses` covers the [home timeline](https://docs.joinmastodon.org/methods/timelines/#home)
and `profile` gives the account's name. Mastodon accepts plain `http` return addresses, so this also
works from a phone on the home network. Its access does not expire.

**Alternative considered**: *masto.js*. Fedivan needs five calls, plus control over time limits and
rate-limit headers, so the library would add more than it saves.

**Protection**: the server address typed by the reader must be a host name, reached over HTTPS. Requests
that carry access details do not follow redirects.

## R5. Order and publication time

**Decision**: order by time, newest first, then by network, then by identifier, so that equal times stay
stable. The time comes from the network:

| Entry | Time used |
|---|---|
| Bluesky post | the earlier of `createdAt` and `indexedAt` |
| Bluesky share | `reason.indexedAt`, the only share time provided |
| Mastodon post or share | the earlier of `created_at` and the time contained in its identifier |

**Rationale**: a post dated in the future must not sit at the top. Bluesky
[sorts its own timeline](https://github.com/bluesky-social/atproto/blob/main/packages/bsky/src/data-plane/server/indexing/plugins/post.ts)
by the same earlier time. Mastodon builds a post's identifier from
[its date, or from the time of arrival if that date is in the future](https://github.com/mastodon/mastodon/blob/main/lib/mastodon/snowflake.rb).
Both values stay the same at each refresh, so Fedivan does not need to remember when it first saw a post.

If a Mastodon identifier has no plausible time in it, the earlier of `created_at` and the time of receipt
is used.

**Known limit**: when several people share one post, Mastodon itself may [send only one of the
shares](https://github.com/mastodon/mastodon/blob/main/app/lib/feed_manager.rb). Fedivan shows every share
it receives.

## R6. Merging without gaps

**Decision**: the browser merges, using these rules. The exact states are in
[data-model.md](./data-model.md#timeline-state-in-the-page).

1. **Do not show too early.** Each network answers in pages. A post is shown once every healthy network
   has been loaded at least as far back as that post, or has no older posts.
2. **Never insert above what is shown.** New or late posts go to the waiting group until the reader asks
   for them. The exception is a network catching up after a failure, which FR-011 allows.
3. **Fill the space between refreshes.** A refresh keeps loading until it reaches posts already known. If
   it cannot within 10 pages, the button restarts the timeline from the newest post, not leaving a
   hidden gap.
4. **A slow network does not block.** After 2 seconds without an answer, the timeline goes on without it.
   After 10 seconds, the request has failed.

**Rationale**: with 50 posts an hour on one side and 2 on the other, simply joining two pages would leave
a gap in the busier network. Merging in the browser lets each network fail alone, and makes filter and
search immediate.

**Alternative considered**: *merging on the server* needs either one request that waits for both
networks, or per-page state on the server.

**Limits of the networks**: a page holds up to 100 entries on Bluesky and
[40 on Mastodon](https://docs.joinmastodon.org/methods/timelines/#home). Mastodon keeps about
[800 entries](https://github.com/mastodon/mastodon/blob/main/app/lib/feed_manager.rb) in a home timeline.
It allows [300 requests in 5 minutes](https://docs.joinmastodon.org/api/rate-limits/); one refresh a
minute is far below that.

## R7. Showing posts safely

**Decision**: the server turns both networks' text into the same small list of parts (text, link,
mention, hashtag, custom emoji, line break). The page never inserts HTML received from a network.

- **Covered content** (FR-015): Mastodon content warnings and sensitive media, and Bluesky's adult,
  graphic and warning labels.
- **Mastodon filters**: Mastodon sends posts that match the reader's own filters and
  [leaves the hiding to the app](https://docs.joinmastodon.org/entities/Filter/). FR-008 forbids hiding,
  so these posts are listed but covered, with the filter's name, including for filters set to "hide".
- **Opening a post** (FR-013): Bluesky posts open on `bsky.app`. Mastodon posts open on the reader's own
  server, where they are signed in and can reply.
- **Media** load straight from each network, with no referrer. The page's rule is `same-origin`, which sends
  none to other sites. `no-referrer` would also make browsers send `Origin: null` with Fedivan's own forms,
  and the cross-site check refuses those with 403. A content security policy limits scripts
  to Fedivan's own.

**Alternative considered**: *cleaning the HTML and inserting it*. One mistake in the cleaning would let a
post run code in a page that has no login.

## R8. Running and packaging

**Decision**: two supported ways, from the same build.

- **Container**: `docker compose up -d`, with the image built locally and the data directory in a volume.
- **Node.js**: `npm ci`, `npm run build`, `npm start`.

Settings are environment variables:

| Variable | Default | Meaning |
|---|---|---|
| `FEDIVAN_PORT` | `4455` | port |
| `FEDIVAN_HOST` | `127.0.0.1` | address to listen on; `0.0.0.0` allows a phone |
| `FEDIVAN_DATA_DIR` | `./data` | where `fedivan.json` lives |
| `FEDIVAN_HOSTNAMES` | empty | extra names allowed in the address bar, such as `nas.local` |
| `FEDIVAN_HTTPS` | `false` | set to `true` behind an HTTPS proxy |

**A small start file is needed**, `server/index.js`, around the server SvelteKit builds:

- *Forms fail over plain HTTP otherwise.* The built server assumes HTTPS, so its cross-site check answered
  403 to a normal form sent over `http`. Telling it the real protocol fixed this for both `127.0.0.1` and a
  home network address (tried). Setting one fixed `ORIGIN` would not do, since a computer and a phone use
  different addresses.
- *Other websites must not reach it.* Fedivan has no login, and a website can point its own name at
  `127.0.0.1` to read a local service. The start file accepts only `localhost`, IP addresses and the names
  in `FEDIVAN_HOSTNAMES`; a foreign name got 421 (tried).
- *The default address is safer.* SvelteKit's own default is to listen on every address.

In the container, the server listens on all addresses, and `compose.yaml` publishes the port on
`127.0.0.1` only.

**Alternatives considered**: *a single executable* is not an official output of SvelteKit's Node adapter.
*Publishing a ready-made image* can come later; building locally keeps the project free of any hosted part.

## R9. Testing

**Decision**: three levels, all with fake networks.

- **Unit** (Vitest): ordering, merging, gaps, recovery, search, and turning each network's posts into the
  common shape. The ordering test uses at least 200 generated posts (SC-003).
- **Integration** (Vitest): the server's modules against a fake Mastodon server and a fake Bluesky
  timeline that can be made slow, broken, or refuse access. After connecting and disconnecting, the data
  directory and the logs are searched for the passwords and tokens used (SC-008).
- **Page** (Playwright): the four user stories, at desktop size and at 360 pixels wide, plus the 1,000-post
  timing.

Bluesky's sign-in is replaced at the edge of `bluesky/auth.ts`, selected when the test build is made. The
normal build contains no test switch. The real sign-in is checked by hand with the
[quickstart](./quickstart.md).

**Rationale**: the constitution forbids needing real accounts, and faking the network at the HTTP level
exercises the real reading and error-handling code.
