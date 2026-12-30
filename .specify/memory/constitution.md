# Fedivan Constitution

Fedivan is a self-hosted, TweetDeck-style reader that brings Bluesky and Mastodon together in one
chronological timeline, with an X List alongside.

## Core Principles

### I. Chronological

- The merged timeline MUST order posts by publication time, newest first.
- Fedivan MUST NOT rank, recommend, boost or hide posts by algorithm. Only a filter or search that
  the reader applies may narrow what is shown.

Rationale: the reader decides what they see, not a ranking system.

### II. Read-Only

- Fedivan MUST NOT post, reply, like, repost, follow or otherwise change anything on a network.
- Clicking a post MUST open it on its original network, where the reader can interact with it.
- Where a network offers read-only access, Fedivan MUST request that and nothing broader.

Rationale: reading is the whole product, and a reader that cannot write cannot do harm on the
reader's accounts.

### III. Personal and Self-Hosted

- Each installation MUST serve one person and run on a machine that person controls.
- Fedivan MUST NOT require a Fedivan account or depend on a service hosted by the project.

Rationale: the reader owns their setup and does not depend on anyone else keeping a service alive.

### IV. Private by Design

- Access to the reader's accounts MUST stay on the reader's side and MUST NOT be sent anywhere
  except to the network it belongs to.
- The Bluesky password MUST NOT be stored or logged. It may only be used to obtain a session.
- Tokens and other secrets MUST NOT be logged or committed to the repository.
- Fedivan MUST NOT include analytics or telemetry.

Rationale: the reader hands over access to their accounts, and that trust is the condition for
using Fedivan at all.

### V. Resilient

- A failure on one network MUST NOT stop the others from loading or being read.
- When a network fails, the interface MUST say which one failed. It MUST NOT fail silently or show
  an incomplete timeline as if it were complete.

Rationale: Fedivan depends on services it does not control, so partial failure is a normal state.

## Product Scope

- Fedivan has two columns: a merged Bluesky and Mastodon timeline, and one public X List chosen by
  the reader. X stays separate because it does not offer free access to the home feed.
- The merged timeline MUST be filterable by network and searchable.
- Columns MUST be reorderable and hideable, and the interface MUST be usable on a phone.
- Out of scope: a new social network, cross-posting, and a service hosted for other people.

## Development Workflow

- Each feature MUST go through Spec Kit: specify, plan, tasks, implement, then converge. Its
  documents live under `specs/` and are committed with the code.
- Specifications MUST describe what the reader gets and why. Technology choices belong in the plan.
- Each plan MUST pass its Constitution Check before implementation starts. Any exception MUST be
  justified in the plan's Complexity Tracking table.
- Automated tests MUST cover timeline ordering, the handling of credentials, and the failure of
  each network. These tests MUST NOT need real accounts.

## Governance

- This constitution takes precedence over other project practices and documents.
- Amendments are made by pull request, state their reason, and take effect when the project owner
  merges them.
- Versions follow semantic versioning: MAJOR for removing or redefining a principle, MINOR for
  adding a principle or section or materially expanding one, PATCH for clarifications.
- Every pull request review MUST check compliance with these principles.

**Version**: 1.0.0 | **Ratified**: 2026-12-30 | **Last Amended**: 2026-12-30
