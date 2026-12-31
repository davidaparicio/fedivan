# Contract: Network Module

Each network lives behind this interface, in `src/lib/server/networks/<network>/`. Nothing else in Fedivan
knows how a network works, and tests can replace either side of it. Types are in
[data-model.md](../data-model.md).

```ts
interface NetworkModule {
  readonly network: Network;

  /** Starts a sign-in. Never receives a password. */
  startConnection(input: {
    identifier: string;          // Bluesky handle, or Mastodon server
    returnTo: string;            // callback address
    acceptBroadAccess: boolean;  // true only after the reader agreed
  }): Promise<
    | { result: 'redirect'; url: string }
    | { result: 'broad_access_needed' }
    | { result: 'invalid'; reason: 'not_found' | 'not_supported' }
  >;

  /** Ends a sign-in, from the network's return address. */
  finishConnection(params: URLSearchParams): Promise<
    { result: 'connected' } | { result: 'refused' } | { result: 'expired' }
  >;

  /** One page of the home timeline, newest first. Without a cursor, the newest page. */
  fetchPage(cursor: string | undefined, signal: AbortSignal): Promise<Page>;

  /** Erases the local access, then tells the network if it can. */
  disconnect(): Promise<void>;
}

interface Page {
  entries: Entry[];
  cursor?: string;       // absent when the network has no older posts
  incomplete?: true;     // the network says it is still preparing the timeline
  skipped: number;       // posts that could not even be placed
}
```

## Obligations

- **Read-only**: a module has no operation that changes anything on a network, apart from registering and
  ending Fedivan's own access.
- **Failures**: all methods throw `NetworkError` with a `Failure`, and nothing else, when the network is the
  cause. `fetchPage` throws `NotConnectedError` when there is no account.
- **Time limits**: `fetchPage` stops when `signal` does. Ending an access waits 5 seconds at most.
- **Secrets**: errors carry no address, header or body received from a network.
- **Order**: `fetchPage` keeps the network's order and drops nothing. Sorting is done in the page.

## Mapping of answers

| Situation | Bluesky | Mastodon | Failure |
|---|---|---|---|
| No answer, or a 5xx error | same | same | `unreachable` |
| An answer that is not the expected format | same | same | `unreachable` |
| Access refused | session can no longer be renewed, or 401 | 401, or 403 | `needs_reconnect` |
| Too many requests | 429, `RateLimit-Reset` | 429, `X-RateLimit-Reset` | `rate_limited` with `retryAt` |
| Timeline being prepared | does not apply | 206 | none; `incomplete` is set |

A Bluesky renewal that fails because the network is down is `unreachable`, and must not erase the session.
