# Implementation Plan: Merged Timeline

**Branch**: `claude/project-thread-83vmu6` | **Date**: 2026-12-31 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/001-merged-timeline/spec.md`

## Summary

Fedivan is one SvelteKit application, written in TypeScript and run as one Node.js process on the
reader's machine. The server holds the access to each network and turns each network's answer into one
common shape. The page asks for each network separately, merges the answers in the browser, and does
the filtering and searching there.

Three choices shape the rest:

- **Each network is loaded by its own request.** A network that is down or slow cannot hold back the
  other, because nothing waits for both.
- **Posts are never written to disk.** The server passes them on and the page keeps them in memory.
  The only file holds account access and settings.
- **Bluesky is asked for one permission only**: reading the home timeline. This is narrower than
  Bluesky's own read-only set, which includes one call that marks notifications as seen.

The reasons, the alternatives and the sources are in [research.md](./research.md).

## Technical Context

**Language/Version**: TypeScript 7.1 on Node.js. The container uses Node.js 26 (current long-term
release); 22.17 is the minimum, set by SvelteKit.

**Primary Dependencies**: SvelteKit 3.7 with Svelte 5, Vite 8 and `@sveltejs/adapter-node` 6;
`@atproto/oauth-client-node` 0.7 for Bluesky sign-in; `htmlparser2` to read Mastodon's HTML; `hls.js`,
loaded only when a Bluesky video is played. Exact versions are pinned in `package.json` and the
lockfile ([R1](./research.md#r1-versions)).

**Storage**: one JSON file, `fedivan.json`, in a data directory only its owner can read. No database
([R2](./research.md#r2-storage)).

**Testing**: Vitest for unit and integration tests, Playwright for the page. Fake networks replace the
real ones, so no test needs an account ([R9](./research.md#r9-testing)).

**Target Platform**: Linux, macOS or Windows for the server, directly or as a container. Current
Chrome, Firefox and Safari for the page, on desktop and phone.

**Project Type**: web application, one project for page and server.

**Performance Goals**: first posts readable within 3 seconds; filter and search under 1 second with
1,000 posts loaded (SC-002, SC-006).

**Constraints**: one network failing leaves the other readable within 5 seconds and is named within 15
(SC-004). Usable at 360 pixels wide (SC-007). No password or access detail left after disconnecting
(SC-008).

**Scale/Scope**: one reader, two accounts at most, one main page, about 1,000 posts loaded at once.

## Constitution Check

*Checked before research and again after design. Both passed, with no exception to justify.*

| Principle | How the plan meets it | Result |
|---|---|---|
| I. Chronological | One ordering rule, by publication or share time ([R5](./research.md#r5-order-and-publication-time)). Nothing is dropped: a post Fedivan cannot display is still listed or counted | Pass |
| II. Read-only | Bluesky: one read permission. Mastodon: `read:statuses` and `profile`. The [network contract](./contracts/network-module.md) has no operation that writes | Pass |
| III. Personal and self-hosted | One process on the reader's machine, no Fedivan account, no project-run service. By default only that machine can reach it | Pass |
| IV. Private by design | Fedivan never sees the Bluesky password. Access details stay in one server-side file and never reach the page. No telemetry | Pass |
| V. Resilient | One request and one status per network, with time limits. Gaps are filled or announced ([R6](./research.md#r6-merging-without-gaps)) | Pass |
| Product scope | Filter, search and phone use are covered. The X List and column handling are separate features | Pass |
| Workflow | Ordering, credentials and each network's failure have automated tests that need no real account | Pass |

Two points to watch:

- **Older Bluesky servers may refuse the narrow permission.** Fedivan then explains that only broad
  access is available and continues only if the reader agrees (FR-004).
- **Access details are not encrypted in the file.** The key would sit beside them, so encryption would
  add little. File permissions protect them, and the README must say so.

## How it works

```text
 Browser (computer or phone)             Fedivan, on the reader's machine          Networks
 ┌──────────────────────────┐            ┌────────────────────────────┐
 │ merge, order, filter,    │ one request│ Bluesky module             │──────▶ Bluesky
 │ search, waiting posts    │───per─────▶│ Mastodon module            │──────▶ Mastodon server
 │ (posts in memory only)   │  network   │ fedivan.json (access)      │
 └──────────────────────────┘            └────────────────────────────┘
```

1. **Opening the page** sends one request per network. If one takes more than 2 seconds, the other's
   posts are shown without it. After 10 seconds it is reported as unreachable.
2. **Scrolling down** loads older posts from both. A post is shown only when no healthy network could
   still deliver one that belongs above it.
3. **Every minute while the page is visible**, Fedivan looks for newer posts. They wait behind a
   "12 new posts" button, so the reading position never moves.
4. **When a network recovers**, its missing posts are added where they belong and the page keeps the
   reader's place.

The shapes and rules are in [data-model.md](./data-model.md), the routes in
[contracts/http.md](./contracts/http.md).

## Project Structure

### Documentation (this feature)

```text
specs/001-merged-timeline/
├── spec.md
├── plan.md                      # This file
├── research.md                  # Decisions, reasons, sources
├── data-model.md                # Stored file, post shapes, timeline rules
├── quickstart.md                # How to check that the feature works
├── contracts/
│   ├── http.md                  # Routes the page uses
│   └── network-module.md        # What each network module must provide
├── checklists/requirements.md
└── tasks.md                     # Created next, by /speckit-tasks
```

### Source Code (repository root)

```text
server/
├── index.js                     # Starts the server: address, host check, http or https
└── config.js                    # Environment variables, read before anything is built
src/
├── app.html
├── hooks.server.ts              # Error logging without secrets
├── lib/
│   ├── timeline/                # Pure logic, no network or page code
│   │   ├── types.ts             # Entry, Post, NetworkStatus
│   │   ├── order.ts             # The ordering rule
│   │   ├── timeline.ts          # Merging, waiting posts, gaps, recovery
│   │   └── search.ts            # Filter and search
│   ├── timeline-loader.svelte.ts # Asks the server for posts, keeps the page's timeline
│   ├── components/              # Post, media, notices, filter bar, account forms
│   └── server/
│       ├── config.ts            # The settings of the running process
│       ├── accounts.ts          # What the page may know about the accounts
│       ├── store.ts             # Reads and writes fedivan.json
│       ├── log.ts
│       └── networks/
│           ├── types.ts         # The network contract
│           ├── bluesky/         # auth.ts, client.ts, normalize.ts
│           └── mastodon/        # address.ts, http.ts, auth.ts, client.ts, normalize.ts
└── routes/
    ├── +page.svelte             # The timeline
    ├── accounts/                # Connect and disconnect
    ├── connect/[network]/callback/+server.ts
    └── api/timeline/[network]/+server.ts
tests/
├── fakes/                       # Fake Bluesky and Mastodon servers
├── fixtures/                    # Invented posts in each network's format
├── unit/
├── integration/
└── e2e/
Dockerfile
compose.yaml
.github/workflows/ci.yml
```

**Structure Decision**: one project. `src/lib/timeline` has no dependency on the page or the server, so
the rules that matter most are tested on their own. SvelteKit refuses to send anything under
`src/lib/server` to the browser, which keeps access details on the server.

## Build order

The risky part comes first.

1. **Bluesky sign-in trial.** A small script signs in with a real account on David's machine and reads
   one page with the single read permission. Nothing else about Bluesky is certain until this works. If
   it fails, use Bluesky's `authViewAll` set and record the choice in `research.md`.
2. **Foundation**: project, server start, stored file, fakes, automated checks.
3. **User Story 1**, then **2**, **3** and **4**, in the order of the spec.
4. **Packaging**: container, README, and the [quickstart](./quickstart.md) run from start to finish.

## Risks

| Risk | What the plan does |
|---|---|
| The single Bluesky permission has only been checked in the library, not with a real sign-in | Step 1 of the build order, with a fallback |
| Bluesky ends the connection after two weeks without a public HTTPS address | The notice offers to reconnect. A longer connection needs a separate, optional setup, left for later |
| Bluesky can only be connected from the machine running Fedivan | The page says so when opened from elsewhere. A machine without a screen uses an SSH tunnel |
| Bluesky's packages are below version 1.0, and SvelteKit 3 is three months old | Exact versions, one module per network, no experimental SvelteKit features |
| Bluesky's packages use zod 3, which has a [known memory problem](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) with no fix in that version | Only replies from the reader's own sign-in servers go through it. Check for an update at each release |
| Anyone on the home network can read the timeline once phone access is on | Off by default, and the README explains it. The spec leaves a login for later |

## Complexity Tracking

No violation to justify.
