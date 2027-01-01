# Tasks: Merged Timeline

**Input**: Design documents from `specs/001-merged-timeline/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: included. The constitution requires automated tests for ordering, credentials and the failure of
each network, and [research R9](./research.md#r9-testing) sets the levels. No test uses a real account.

## Format: `[ID] [P?] [Story?] Description`

- **[P]**: can be done at the same time as the other [P] tasks around it (different files, nothing unfinished
  needed).
- **[US1]** to **[US4]**: the user story the task belongs to.
- **David**: the task needs David's own accounts and machine. Everything else can be done without them.
- Paths start at the repository root. Field rules are in `data-model.md` and are cited, not repeated.

---

## Phase 1: Setup

**Purpose**: settle the one uncertain point, then create the project.

- [ ] T001 Write the Bluesky sign-in trial in `trials/bluesky-sign-in/` (`package.json`, `trial.mjs`, `README.md`), separate from the app, with `@atproto/oauth-client-node` 0.7.0. It takes a handle, signs in as a local client with the two permissions in research R3, listens for the return on `127.0.0.1`, and reads one page of `app.bsky.feed.getTimeline`. It then reports: permission granted, number of posts read, whether a forced session renewal works, and whether `app.bsky.actor.getPreferences` is refused, as it should be. `--fallback` asks for `authViewAll` instead. Sessions stay in memory, nothing secret or personal is printed, and the access is ended on exit. The README gives the exact commands
- [ ] T002 **David**: run the trial by following `trials/bluesky-sign-in/README.md`, check that Bluesky's page asks only for reading the timeline, and share the printed report. If the sign-in or the reading fails, run it again with `--fallback`
- [ ] T003 Record the result in `specs/001-merged-timeline/research.md` (R3, "Still to prove"). If only the fallback works, also update the permission in `specs/001-merged-timeline/plan.md` and redo its Constitution Check, because `authViewAll` includes a call that marks notifications as seen. If neither works, stop and plan Bluesky again
- [X] T004 [P] Create the SvelteKit project: `package.json` and `package-lock.json` with the exact versions in research R1 and the scripts `dev`, `build`, `start`, `check`, `test`, `test:e2e`; `tsconfig.json`; `vite.config.ts`, which also holds SvelteKit's own settings because SvelteKit 3 no longer reads `svelte.config.js`; `src/app.html`; `.gitignore` covering `data/`, `build/`, `build-test/` and `node_modules/`
- [X] T005 Configure the tests: Vitest in `vitest.config.ts` for `tests/unit/` and `tests/integration/`, and Playwright in `playwright.config.ts` for `tests/e2e/`, running every page test at desktop size and at 360 pixels wide (SC-007)

**Checkpoint**: Bluesky sign-in is proven, and an empty project builds.

---

## Phase 2: Foundational

**Purpose**: what every story needs. No story can start before this phase is done.

- [X] T006 Define the shared types in `src/lib/timeline/types.ts` exactly as in data-model.md, "Sent to the page" and "Status of one network": `Network`, `Entry`, `Post`, `Author`, `Cover`, `TextPart`, `Media`, `Failure`, `FailureKind`
- [X] T007 Define the network contract in `src/lib/server/networks/types.ts` from `contracts/network-module.md`: `NetworkModule`, `Page`, `NetworkError`, `NotConnectedError`

### Tests

- [X] T008 [P] Test the stored file in `tests/unit/store.test.ts`: whole-file replacement, modes `0700` and `0600` (skipped on Windows), two changes at once, pending connections removed on use and after one hour, and an unreadable file that stops the start and is left untouched
- [X] T009 [P] Test the built server in `tests/integration/server.test.ts`: default address, 421 for a foreign `Host`, names in `FEDIVAN_HOSTNAMES` accepted, a normal form accepted over plain HTTP from `127.0.0.1` and from a home network address, 403 for a form from another site, and the security headers

### Implementation

- [X] T010 [P] Read and check the five environment variables of research R8 in `src/lib/server/config.ts`, with a clear message for a wrong value
- [X] T011 [P] Write the logger in `src/lib/server/log.ts` and the error handling in `src/hooks.server.ts`. Log a route and a kind of error only, never query parameters, headers, bodies or fields marked SECRET. Send `Cache-Control: no-store` on timeline and account answers
- [X] T012 Write `src/lib/server/store.ts` (after T010), with changes made one at a time. Apply the definitions in `data-model.md` for `StoredFile.version`, `StoredFile.accounts`, `StoredFile.pending`, `BlueskyAccount.state`, `BlueskyAccount.session`, `MastodonAccount.state`, `MastodonAccount.client`, `MastodonAccount.token`, `PendingConnection.key`, `PendingConnection.network`, `PendingConnection.createdAt` and `PendingConnection.data`
- [X] T013 Write the start file `server/index.js` around the built server: address, host check, and the real protocol given to SvelteKit (research R8)
- [X] T014 Set the content security policy in `vite.config.ts` and the no-referrer rule in `src/app.html`: scripts from Fedivan only, media from any `https` address, and what `hls.js` needs to play Bluesky video (research R7)
- [ ] T015 [P] Write invented posts in each network's own format in `tests/fixtures/bluesky.ts` and `tests/fixtures/mastodon.ts`, covering every edge case in spec.md, plus a generator of any number of posts at chosen times
  - *Mastodon part done. Left for Bluesky: `tests/fixtures/bluesky.ts`.*
- [ ] T016 Write the fake networks `tests/fakes/mastodon.ts` (registration, sign-in, account, timeline, ending access) and `tests/fakes/bluesky.ts` (timeline), each able to be slow, silent, broken, refuse access, or limit requests (after T015)
  - *Mastodon part done. Left for Bluesky: `tests/fakes/bluesky.ts`.*
- [ ] T017 Connect the fakes to the built server: `tests/fakes/route-fetch.js`, loaded with `node --import`, sends calls for invented host names to the fakes, so the normal build needs no change; `vite.config.e2e.ts` makes the test build in `build-test/`, where only the sign-in edge of `src/lib/server/networks/bluesky/auth.ts` is replaced by `tests/fakes/bluesky-auth.ts` (research R9)
  - *Mastodon part done. Left for Bluesky: `vite.config.e2e.ts` and the replaced sign-in, which need `bluesky/auth.ts` to exist. Until then the page tests use the normal build.*
- [X] T018 [P] Create the page frame in `src/routes/+layout.svelte` and `src/app.css`: one readable column, light and dark, no sideways scrolling at 360 pixels (FR-016)
- [X] T019 Run types, unit, integration and page tests on each pull request in `.github/workflows/ci.yml`, and check there that the normal build contains nothing from `tests/`

**Checkpoint**: the server starts, refuses foreign names, and the tests run on GitHub.

---

## Phase 3: User Story 1 - Read both networks in one timeline (Priority: P1) 🎯 MVP

**Goal**: connect Bluesky, Mastodon or both, and read one chronological timeline.

**Independent Test**: connect both fake accounts with posts at known, interleaved times. Every post shows
once in the right order, and each click opens the matching post on its network.

### Tests for User Story 1

Write these first and see them fail.

- [X] T020 [P] [US1] Test the order in `tests/unit/order.test.ts`: at least 200 generated posts from both networks, equal times stay stable (SC-003, FR-007)
- [X] T021 [P] [US1] Test merging in `tests/unit/timeline.test.ts`: rules 1 to 5 and 7 of data-model.md, 50 posts against 2 with no gap, one network running out, the same share received twice, a refresh that cannot reach known posts within 10 pages
- [ ] T022 [P] [US1] Test turning Bluesky posts into entries in `tests/unit/bluesky-normalize.test.ts`: times of research R5, shares, replies, quotes, media, labels, unreadable and unplaceable posts
- [X] T023 [P] [US1] Test turning Mastodon posts into entries in `tests/unit/mastodon-normalize.test.ts`: the same cases, plus HTML text with hostile content, custom emoji, content warnings, the reader's own filters, and posts that are not public
- [X] T024 [P] [US1] Test Mastodon connection and reading in `tests/integration/mastodon.test.ts`: every form of address accepted by `contracts/http.md`, `read:accounts` used when `profile` is missing, refused and expired sign-ins, 206, no redirect followed with access details
- [ ] T025 [P] [US1] Test Bluesky connection and reading in `tests/integration/bluesky.test.ts`: permission requested, broad access asked for only after agreement, session kept after a restart
- [ ] T026 [P] [US1] Test the routes in `tests/integration/routes.test.ts` against `contracts/http.md`: 404 for an unknown network, every outcome of connect, callback and disconnect, and no access detail in any answer
  - *Mastodon part done. Left for Bluesky: the same outcomes for Bluesky.*
- [ ] T027 [P] [US1] Test secrets in `tests/integration/secrets.test.ts`: connect, read, fail and disconnect on both networks, then search the data directory and the logs for every password and token used (SC-008, FR-005)
  - *Mastodon part done. Left for Bluesky: the same check for Bluesky, password included.*
- [ ] T028 [P] [US1] Test the page in `tests/e2e/read.spec.ts`: all ten acceptance scenarios of User Story 1, and the first posts within 3 seconds with both networks answering (SC-002)
  - *Mastodon part done. Left for Bluesky: scenarios 2, 4 and 9 with both networks, and scenario 10.*

### Implementation for User Story 1

**Timeline rules**

- [X] T029 [P] [US1] Write the ordering rule in `src/lib/timeline/order.ts`, using `Entry.sortTime`, `Entry.network` and `Entry.key` as defined in `data-model.md`
- [X] T030 [US1] Write merging, the floor, waiting posts, older pages, refreshes, restart and disconnect in `src/lib/timeline/timeline.ts` as functions from a state and an event to a new state (data-model.md, "Timeline state in the page", phases `loading` and `ready`). A network that fails is marked `failed` and never counted as complete; User Story 2 adds recovery

**Mastodon**

- [X] T031 [P] [US1] Turn posts into entries in `src/lib/server/networks/mastodon/normalize.ts`, reading HTML with `htmlparser2`. Apply `data-model.md` for `Entry.sharedBy`, `Post.url`, `Post.text`, `Post.media`, `Post.link`, `Post.replyTo`, `Post.quote`, `Post.cover`, `Post.isPublic`, `Post.unreadable`, `Cover.hides`, `TextPart.type`, `TextPart.url`, `TextPart.image`, `Media.type`, `Media.url`, `Media.preview`, `Media.description`, `Media.width`, `Media.height` and `Author.avatar`. Posts open on the reader's own server (research R7)
- [X] T032 [P] [US1] Write registration, sign-in with PKCE, return and disconnect in `src/lib/server/networks/mastodon/auth.ts` (research R4), storing `MastodonAccount.scope` and `MastodonAccount.state` as defined in `data-model.md`
- [X] T033 [US1] Read one page of the home timeline in `src/lib/server/networks/mastodon/client.ts`, with the 206 answer giving `incomplete`, and every other problem giving `unreachable` for now (after T031, T032)

**Bluesky** (needs the trial's result, T003)

- [ ] T034 [P] [US1] Turn posts into entries in `src/lib/server/networks/bluesky/normalize.ts`, for the same `data-model.md` fields: `Entry.sharedBy`, `Post.url`, `Post.text`, `Post.media`, `Post.link`, `Post.replyTo`, `Post.quote`, `Post.cover`, `Post.isPublic`, `Post.unreadable`, `Cover.hides`, `TextPart.type`, `TextPart.url`, `Media.type`, `Media.url`, `Media.preview`, `Media.description`, `Media.width`, `Media.height` and `Author.avatar`. Posts open on `bsky.app`
- [ ] T035 [US1] Write sign-in, return, resuming and disconnect in `src/lib/server/networks/bluesky/auth.ts` with the permission settled in T003, storing `BlueskyAccount.scope`, `BlueskyAccount.broadAccess` and `BlueskyAccount.session` as defined in `data-model.md`. Only one renewal runs at a time. When the server refuses the permission, answer `broad_access_needed`
- [ ] T036 [US1] Read one page of the home timeline in `src/lib/server/networks/bluesky/client.ts`, with every problem giving `unreachable` for now (after T034, T035)

**Routes**

- [ ] T037 [US1] List the two modules in `src/lib/server/networks/index.ts` and write `src/routes/api/timeline/[network]/+server.ts`, with the 10-second limit, as in `contracts/http.md`
  - *Mastodon part done. Left for Bluesky: adding the Bluesky module to the list.*
- [ ] T038 [US1] Write the connect and disconnect actions in `src/routes/accounts/+page.server.ts` and the return in `src/routes/connect/[network]/callback/+server.ts`, including the message shown when Bluesky is connected from another machine
  - *Mastodon part done. Left for Bluesky: the message shown when Bluesky is connected from another machine.*
- [ ] T039 [US1] Write the accounts page in `src/routes/accounts/+page.svelte` with its forms in `src/lib/components/AccountForm.svelte`, the broad access warning before continuing (FR-004), and the two-week limit of the Bluesky connection
  - *Mastodon part done. Left for Bluesky: the broad access warning and the two-week limit.*

**Page**

- [ ] T040 [P] [US1] Show media in `src/lib/components/Media.svelte`: images, video and audio with their descriptions, `hls.js` loaded only when a Bluesky video is played where needed
  - *Mastodon part done. Left for Bluesky: `hls.js`, which only Bluesky videos need.*
- [ ] T041 [US1] Show one entry in `src/lib/components/Post.svelte`: everything in FR-009, local time (FR-010), covered content with a button to reveal it (FR-015), not-public mark, and a click that opens a new tab while links and media keep working on their own (FR-013). No action on a network is offered (FR-014)
  - *Mastodon part done. Left for Bluesky: a check with real Bluesky entries.*
- [X] T042 [US1] Write the page's loader in `src/lib/timeline-loader.svelte.ts`: one request per network, the 2-second wait, older pages, a refresh on demand and every minute while the page is visible, and removal of a network that answers `not_connected`. It is outside `src/lib/timeline/`, which must stay free of network code
- [X] T043 [US1] Write the timeline page in `src/routes/+page.server.ts` and `src/routes/+page.svelte`: invitation to connect, "new posts" button, load older on scrolling, end of history per network, reading position kept, a plain message when a network failed or posts were `skipped`, and a separate one when there is nothing to show

**Checkpoint**: T020 to T028 pass, and part 1 of `quickstart.md` can be tried with real accounts.

---

## Phase 4: User Story 2 - Keep reading when a network fails (Priority: P2)

**Goal**: the other network stays readable, and the reader knows what failed and what to do.

**Independent Test**: make each fake network unreachable, slow, and refusing access in turn. The other one
stays readable and the failing one is named.

### Tests for User Story 2

- [ ] T044 [P] [US2] Test every line of the table "Mapping of answers" in `contracts/network-module.md` for both networks in `tests/integration/failures.test.ts`, including a Bluesky renewal that fails because the network is down and must keep the session, and errors that carry nothing received from a network
- [ ] T045 [P] [US2] Test slowness, failure and recovery in `tests/unit/timeline-recovery.test.ts`: rules 2 and 6 and the "Phases" table of data-model.md, including recovery that stops halfway
- [ ] T046 [P] [US2] Test the page in `tests/e2e/failures.spec.ts`: the six acceptance scenarios of User Story 2 with each network failing, the other readable within 5 seconds and the failure named within 15 (SC-004), and Fedivan's own server stopped

### Implementation for User Story 2

- [ ] T047 [P] [US2] Map Mastodon's answers to `Failure.kind` and `Failure.retryAt` (`data-model.md`) in `src/lib/server/networks/mastodon/client.ts`. Refused access sets `MastodonAccount.state` and erases the secrets, as in its "Account states" table
- [ ] T048 [P] [US2] Map Bluesky's answers to `Failure.kind` and `Failure.retryAt` (`data-model.md`) in `src/lib/server/networks/bluesky/client.ts`. Refused access sets `BlueskyAccount.state` and erases the session; an unreachable network changes neither
- [ ] T049 [US2] Add the phases `slow`, `failed` and `catching_up`, `lastSuccess`, and recovery in the right place to `src/lib/timeline/timeline.ts`
- [ ] T050 [US2] Add retry, waiting until `retryAt`, recovery pages and "Fedivan is not answering" to `src/lib/timeline-loader.svelte.ts`
- [ ] T051 [P] [US2] Write `src/lib/components/NetworkNotice.svelte`: the network's name, the reason in plain words, when it was last updated if it was during this visit, and a button to retry or reconnect (FR-018, FR-019)
- [ ] T052 [US2] Show the notices in `src/routes/+page.svelte`, and choose the empty message in `src/lib/timeline/empty.ts` in the order given by data-model.md (FR-020)
- [ ] T053 [US2] Let the reader reconnect from `src/routes/accounts/+page.svelte` and `src/routes/accounts/+page.server.ts`: the same account (`BlueskyAccount.did`, `MastodonAccount.server` with `MastodonAccount.accountId`, in `data-model.md`) resumes, a different one replaces the first and its posts

**Checkpoint**: User Stories 1 and 2 work. This is the first version fit for daily reading.

---

## Phase 5: User Story 3 - Filter by network (Priority: P3)

**Goal**: show both networks, Bluesky only, or Mastodon only.

**Independent Test**: with posts from both loaded, switch between the three choices and check what shows.

### Tests for User Story 3

- [ ] T054 [P] [US3] Test the filter in `tests/unit/filter.test.ts`: order kept, waiting posts left out, and the empty message when the chosen network has failed
- [ ] T055 [P] [US3] Test the page in `tests/e2e/filter.spec.ts`: the four acceptance scenarios of User Story 3

### Implementation for User Story 3

- [ ] T056 [P] [US3] Write the network filter in `src/lib/timeline/search.ts`, applied to shown entries only
- [ ] T057 [P] [US3] Write `src/lib/components/FilterBar.svelte`: three choices, visible while active, one action to return to both (FR-021, FR-023)
- [ ] T058 [US3] Use the filter in `src/routes/+page.svelte`, and in `src/lib/timeline-loader.svelte.ts` make "load older" continue until one more match appears or 5 pages per network have been read

**Checkpoint**: User Stories 1 to 3 work.

---

## Phase 6: User Story 4 - Search the timeline (Priority: P4)

**Goal**: find a loaded post again from a word or a name.

**Independent Test**: load posts with known text and authors, search, and check that exactly the matching
posts show.

### Tests for User Story 4

- [ ] T059 [P] [US4] Test search in `tests/unit/search.test.ts`: case and accents ("ete" finds "Été"), every searchable field in data-model.md, combined with the filter, and 1,000 posts in under 1 second (SC-006, FR-022)
- [ ] T060 [P] [US4] Test the page in `tests/e2e/search.spec.ts`: the five acceptance scenarios of User Story 4, and results on screen in under 1 second with 1,000 posts loaded

### Implementation for User Story 4

- [ ] T061 [US4] Add search to `src/lib/timeline/search.ts`, with the searchable text prepared once per entry and again when the entry's content is updated
- [ ] T062 [US4] Add the search box to `src/lib/components/FilterBar.svelte`, with a button to clear it
- [ ] T063 [US4] Show how far back the search goes, "no match", and the offers to clear it or load older posts in `src/routes/+page.svelte` (FR-024)

**Checkpoint**: all four stories work.

---

## Phase 7: Polish and packaging

- [ ] T064 [P] Package Fedivan in `Dockerfile`, `.dockerignore` and `compose.yaml`: Node.js 26, not run as root, data in a volume, port published on `127.0.0.1` only (research R8)
- [ ] T065 [P] Write `README.md`: what Fedivan is, both ways to start it, settings, connecting from a machine without a screen, the two-week limit of Bluesky's connection, access details kept unencrypted in one protected file, and who can read the timeline once phone access is on
- [ ] T066 Build and start the container in `.github/workflows/ci.yml`, and check that the page answers (after T064)
- [ ] T067 Check all routes and screens against `.specify/memory/constitution.md` and `contracts/http.md`, and correct `specs/001-merged-timeline/plan.md` where the structure changed
- [ ] T068 Delete `trials/bluesky-sign-in/`; its result stays in `specs/001-merged-timeline/research.md`
- [ ] T069 **David**: follow `specs/001-merged-timeline/quickstart.md` from start to finish with real accounts and a phone, and note the time taken to connect (SC-001)

---

## Dependencies

```text
T001 ─▶ T002 (David) ─▶ T003 ─────────────────────┐
T004 ─▶ T005 ─▶ Phase 2 ─▶ US1: rules, Mastodon ──┴─▶ US1: Bluesky ─▶ US2 ─▶ US3 ─▶ US4 ─▶ Phase 7
```

- **The trial comes first.** Nothing in the Bluesky part of User Story 1 (T034 to T036) starts before T003.
  The project, the foundation and the Mastodon part do not depend on its result, so they can go on while
  waiting for David.
- **User Story 1** needs Phase 2 only.
- **User Stories 2, 3 and 4** each need User Story 1's timeline. They can be tested separately. Story 3 uses
  the empty messages of Story 2 (T052), and Story 4 extends the files of Story 3 (T056, T057), so the
  order of the spec is also the simplest order to build.
- **Within a story**: tests, then rules and network modules, then routes, then the page.

## What can be done at the same time

- **Setup**: T004 beside T001.
- **Foundation**: T008 and T009; then T010, T011, T015 and T018.
- **User Story 1**: T020 to T028; then T029, T031, T032, T034 and T040. Mastodon (T031 to T033) and
  Bluesky (T034 to T036) are separate from start to finish.
- **User Story 2**: T044 to T046; then T047, T048 and T051.
- **User Story 3**: T054 and T055; then T056 and T057.
- **User Story 4**: T059 and T060.
- **Packaging**: T064 and T065.

## How to deliver it

1. **Trial** (T001 to T003): a small pull request on its own, so David can run it straight away.
2. **Foundation** (T004 to T019).
3. **First version to try** (MVP): User Story 1. Stop there and read with real accounts.
4. **First version for daily use**: User Story 2.
5. **Filter**, **search**, then **packaging**, each usable as soon as it is merged.

## Where each requirement is built and checked

| Requirement | Built in | Checked in |
|---|---|---|
| FR-001 | T032, T035, T038, T039 | T024, T025, T028 |
| FR-002 | T030, T032, T035, T038 | T026, T027, T028 |
| FR-003 | T012, T035 | T025, T028 |
| FR-004 | T001, T032, T035, T039 | T002, T024, T025, T028 |
| FR-005 | T011, T012, T032, T035 | T024, T027 |
| FR-006 | T033, T036 | T022, T023, T028 |
| FR-007 | T029, T031, T034 | T020, T022, T023 |
| FR-008 | T030, T031, T034 | T021, T023 |
| FR-009 | T031, T034, T041 | T022, T023, T028 |
| FR-010 | T041 | T028 |
| FR-011 | T030, T042, T049 | T021, T028, T045 |
| FR-012 | T030, T042, T043 | T021, T028 |
| FR-013 | T031, T034, T041 | T028 |
| FR-014 | T007, T041 | T067 |
| FR-015 | T031, T034, T041 | T022, T023, T028 |
| FR-016 | T005, T018 | T028, T046, T055, T060 |
| FR-017 | T042, T049, T050 | T045, T046 |
| FR-018 | T047, T048, T051 | T044, T046 |
| FR-019 | T050, T051, T053 | T046 |
| FR-020 | T052, T063 | T046, T054, T060 |
| FR-021 | T056, T057 | T054, T055 |
| FR-022 | T061 | T059 |
| FR-023 | T057, T058, T062 | T055, T059, T060 |
| FR-024 | T063 | T060 |

| Success criterion | Checked in |
|---|---|
| SC-001 | T069 |
| SC-002 | T028, T069 |
| SC-003 | T020 |
| SC-004 | T046 |
| SC-005 | T022, T023, T028 |
| SC-006 | T059, T060 |
| SC-007 | T028, T046, T055, T060 |
| SC-008 | T027, T069 |
