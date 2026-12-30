# Feature Specification: Merged Timeline

**Feature Branch**: `claude/project-thread-hlb51f`

**Created**: 2026-12-30

**Status**: Draft

**Input**: User description: "Merged timeline: posts from the people the reader follows on Bluesky and Mastodon, mixed together newest first in one column, with filtering by network and search. Read-only; clicking a post opens it on its original network. If one network is down the other keeps working and the user is told what failed. The X List column is a separate feature."

## User Scenarios & Testing *(mandatory)*

"The reader" is the one person an installation serves.

### User Story 1 - Read both networks in one timeline (Priority: P1)

The reader connects their Bluesky account and their Mastodon account, then opens Fedivan and sees
posts from the people they follow on both, mixed in one column with the newest first. They scroll
down for older posts, refresh for newer ones, and click a post to open it on its own network when
they want to reply or like.

**Why this priority**: This is the product. Without it, the reader still has to switch between apps.

**Independent Test**: Connect one test account on each network whose followed people have posted at
known, interleaved times. Check that the column shows every post in the right order, and that
clicking each one opens the matching post on its network.

**Acceptance Scenarios**:

1. **Given** no account is connected, **When** the reader opens Fedivan, **Then** they are invited to
   connect Bluesky, Mastodon, or both.
2. **Given** both accounts are connected, **When** the reader opens the timeline, **Then** posts from
   both networks appear in one column, newest first, each marked with its network.
3. **Given** only one account is connected, **When** the reader opens the timeline, **Then** it shows
   that network's posts and works normally.
4. **Given** the timeline is open, **When** the reader scrolls to the end of the loaded posts,
   **Then** older posts from both networks are added below, and none is inserted above a post that
   was already shown.
5. **Given** the reader is partway down the timeline, **When** newer posts are found, **Then** they are
   told how many are waiting, and their reading position does not move until they ask to see them.
6. **Given** a post in the timeline, **When** the reader clicks it, **Then** that post opens on its
   original network in a new tab, and the timeline keeps its position.
7. **Given** a followed person shared someone else's older post, **When** it appears in the timeline,
   **Then** it is placed at the time it was shared, and shows who shared it, who wrote it, and when it
   was first published.
8. **Given** an account is connected, **When** the reader closes Fedivan and opens it again, **Then** the
   account is still connected.
9. **Given** both accounts are connected, **When** the reader disconnects one, **Then** its posts and
   access details are removed and the other account keeps working.
10. **Given** a network cannot limit Fedivan to read-only access, **When** the reader is about to connect
    it, **Then** they are told so before they continue.

---

### User Story 2 - Keep reading when a network fails (Priority: P2)

One network is down, slow, or no longer accepts the reader's connection. The reader still gets the
other network's posts and can see which network is missing and what they can do about it.

**Why this priority**: Fedivan depends on services it does not control, so this will happen in normal
use. An incomplete timeline that looks complete would mislead the reader.

**Independent Test**: With both accounts connected, make each network fail in turn (unreachable, too
slow, connection refused). Check that the other one stays readable and the failing one is named.

**Acceptance Scenarios**:

1. **Given** both accounts are connected and Mastodon is unreachable, **When** the reader opens the
   timeline, **Then** Bluesky posts appear and a visible notice says Mastodon could not be loaded.
2. **Given** both accounts are connected and Bluesky is unreachable, **When** the reader opens the
   timeline, **Then** Mastodon posts appear and a visible notice says Bluesky could not be loaded.
3. **Given** posts from a network are already shown, **When** a later refresh of that network fails,
   **Then** those posts stay visible and the notice says when that network was last updated.
4. **Given** a network no longer accepts the reader's connection, **When** the timeline loads,
   **Then** the notice says so and offers to reconnect that account.
5. **Given** a network has failed, **When** the reader retries and the network has recovered, **Then**
   its posts are merged in the right order and the notice disappears.
6. **Given** both networks have failed and nothing is loaded, **When** the reader opens the timeline,
   **Then** they see both failures named, not a message saying there are no posts.

---

### User Story 3 - Filter by network (Priority: P3)

The reader wants to see only Bluesky or only Mastodon for a while, then go back to both.

**Why this priority**: Useful as soon as the merged timeline exists, but the timeline is valuable
without it.

**Independent Test**: With posts from both networks loaded, switch between both, Bluesky only and
Mastodon only, and check which posts are shown.

**Acceptance Scenarios**:

1. **Given** posts from both networks are shown, **When** the reader selects Bluesky only, **Then**
   only Bluesky posts remain, still newest first.
2. **Given** a network filter is on, **When** the reader looks at the timeline, **Then** it is clear
   that a filter is on, and one action returns to both networks.
3. **Given** a network filter is on, **When** the reader loads older posts or refreshes, **Then** the
   filter still applies.
4. **Given** the reader filters on a network that has failed, **When** no posts can be shown, **Then**
   the timeline says that the network failed, not that there are no posts.

---

### User Story 4 - Search the timeline (Priority: P4)

The reader remembers seeing something and types a word or a name to find it among the posts loaded
in the timeline.

**Why this priority**: It helps the reader find a post again, but daily reading works without it.

**Independent Test**: Load posts with known text and authors, search for words and names, and check
that exactly the matching posts are shown.

**Acceptance Scenarios**:

1. **Given** posts are loaded, **When** the reader types a word, **Then** only posts whose text or
   author matches remain, newest first.
2. **Given** a post contains "Été", **When** the reader searches for "ete", **Then** the post is found.
3. **Given** a network filter is on, **When** the reader searches, **Then** only posts that match both
   are shown.
4. **Given** a search is active, **When** the reader looks at the results, **Then** they are told how
   far back the search goes and can load older posts to extend it.
5. **Given** a search has no match, **When** the results are shown, **Then** the timeline says so and
   offers to clear the search or load older posts.

### Edge Cases

- **Uneven activity**: one network has 50 posts in the last hour and the other has 2. Older posts must
  still be added in order, with no silent gap for the busier network.
- **Same publication time**: posts with identical times keep a stable order between refreshes.
- **Wrong publication time**: a post dated in the future must not stay stuck at the top. It is placed
  no later than the time Fedivan first received it.
- **Repeated shares**: when several followed people share the same post, each share appears at its own
  time. The same share never appears twice.
- **Same content on both networks**: a person who posts the same text on both appears twice, once per
  network, because these are two different posts.
- **Content warnings and sensitive media**: the text or media stays covered until the reader chooses
  to reveal it. The post itself is still listed.
- **Deleted or edited posts**: a refresh shows the current state for posts it receives again. A post
  deleted since it was loaded may still be listed, and clicking it shows what the network answers.
- **Posts without text**: a post with only images or video shows its media, or a description of it.
- **End of history**: a network may only provide a limited number of past posts. When one runs out, the
  timeline says which network has no older posts and continues with the other.
- **Follows nobody**: when the networks answer but there is nothing to show, the timeline says so,
  and this looks different from a failure.
- **Posts that are not public**: followers-only posts and private mentions appear when the network puts
  them in the reader's home timeline. They are marked as not public, and opening one may require being
  signed in on that network.

## Requirements *(mandatory)*

### Functional Requirements

**Accounts**

- **FR-001**: The reader MUST be able to connect one Bluesky account and one Mastodon account, on any
  Mastodon server, and to use the timeline with only one of them.
- **FR-002**: The reader MUST be able to disconnect an account. This MUST remove its access details and
  its posts from Fedivan.
- **FR-003**: A connected account MUST stay connected between visits until the reader disconnects it or
  the network ends the connection.
- **FR-004**: Fedivan MUST request read-only access wherever the network offers it. Where it does not,
  Fedivan MUST tell the reader before they connect.
- **FR-005**: Fedivan MUST NOT store or log the Bluesky password, and MUST NOT send an account's access
  details anywhere except to the network they belong to.

**Timeline**

- **FR-006**: The timeline MUST show, in one column, the posts that each connected network provides for
  the people the reader follows, including their replies and the posts they share.
- **FR-007**: Posts MUST be ordered by publication time, newest first, across both networks. A shared
  post MUST be placed at the time it was shared.
- **FR-008**: Fedivan MUST NOT rank, recommend, insert or hide posts. Only a filter or search that the
  reader applies may narrow the timeline.
- **FR-009**: Each post MUST show its network, author name and handle, publication time, text, and
  media, and MUST say when it is a reply or a shared post, or quotes another post.
- **FR-010**: Publication times MUST be shown in the reader's local time zone.
- **FR-011**: The reader MUST be able to load older posts. Loading them MUST NOT insert a post above one
  already shown, except for a network that has just recovered from a failure.
- **FR-012**: The reader MUST be able to refresh on demand, and Fedivan MUST also look for newer posts
  while the timeline is open. Newer posts MUST NOT move the reading position.
- **FR-013**: Clicking a post MUST open that post on its original network without losing the reader's
  place. Links and media inside a post MUST remain usable on their own.
- **FR-014**: The timeline MUST NOT offer any action that changes something on a network.
- **FR-015**: Media and text that the network marks as sensitive MUST stay covered until the reader
  reveals them.
- **FR-016**: The timeline MUST be usable on a phone, without sideways scrolling.

**Failures**

- **FR-017**: A failure or delay on one network MUST NOT stop the other from loading, refreshing, being
  filtered or being searched.
- **FR-018**: When a network fails, the timeline MUST name it, say in plain words what happened
  (unreachable, connection no longer accepted, or too many requests), and say when it was last updated.
- **FR-019**: The reader MUST be able to retry a failed network, or reconnect it when its connection is no
  longer accepted.
- **FR-020**: "No posts", "no match" and "a network failed" MUST be shown as different states.

**Filter and search**

- **FR-021**: The reader MUST be able to show both networks, Bluesky only, or Mastodon only.
- **FR-022**: The reader MUST be able to search the loaded posts by text, author name and handle,
  ignoring case and accents.
- **FR-023**: Filter and search MUST combine, MUST keep the newest-first order, and MUST stay visible and
  easy to clear while active.
- **FR-024**: Search MUST say how far back the loaded posts go, so that a missing result is not mistaken
  for a post that does not exist.

### Key Entities

- **Connected account**: the reader's account on one network. Has a network, a handle, a server (for
  Mastodon), and a state: connected, or needs reconnecting.
- **Post**: something published on one network. Has an author, publication time, text, media, sensitive
  marking, an address on its network, and possibly a post it replies to or quotes.
- **Timeline entry**: one line in the timeline. Either a post, or a share of a post by a followed
  person. Has the time that decides its position.
- **Network status**: how the last attempt to load one network went. Has a result, a reason when it
  failed, and the time of the last success.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A reader with both accounts at hand can connect them and see their merged timeline in
  under 5 minutes.
- **SC-002**: On a normal home connection, with both networks answering normally, the first posts are
  readable within 3 seconds of opening the timeline.
- **SC-003**: In a test set of at least 200 posts across both networks, 100% appear exactly once and in
  the right order.
- **SC-004**: When either network is down, posts from the other are readable within 5 seconds, and the
  failing network is named within 15 seconds.
- **SC-005**: 100% of clicked posts open the matching post on its original network.
- **SC-006**: With 1,000 posts loaded, filter and search results appear in under 1 second.
- **SC-007**: On a 360-pixel-wide phone screen, the reader can complete all four user stories.
- **SC-008**: After connecting, using and disconnecting both accounts, no password or access detail is
  found in Fedivan's stored data or logs.

## Assumptions

- **Shared posts** are placed at the time of the share. The share is what the followed person
  published, and this is where the reader would see it on the network itself.
- **Search covers loaded posts only.** Searching everything on each network is a different feature.
- **One account per network.** Several accounts on the same network are left for later.
- **What counts as "people the reader follows"** is what each network puts in its home or following
  timeline. On Mastodon this also includes posts from hashtags the reader follows.
- **The networks' own rules apply first.** People the reader has muted or blocked on a network stay
  hidden, because the network does not provide their posts. Fedivan adds no hiding of its own.
- **No long-term archive.** Fedivan shows what the networks still provide and is not a backup of posts.
- **Access to the installation** (who can reach the page on the reader's machine or home network) is the
  reader's responsibility for this feature. Fedivan has no login of its own yet.
- **Out of scope**: the X List column, reordering and hiding columns, notifications, direct messages as
  a separate view, reading full conversations inside Fedivan, and any posting or reacting.
- **Dependencies**: the reader already has an account on at least one network, and both networks keep
  offering free access to the reader's own timeline.
