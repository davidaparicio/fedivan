# Contract: HTTP Routes

Used by Fedivan's own page. It is not a public interface and may change with the page.

| Route | Purpose |
|---|---|
| `GET /` | The timeline. Knows which accounts are connected, and their state |
| `GET /accounts` | Connect and disconnect |
| `POST /accounts?/connect` | Start a sign-in |
| `POST /accounts?/disconnect` | Remove an account |
| `GET /connect/{network}/callback` | Return from a network's sign-in page |
| `GET /api/timeline/{network}` | One page of one network's timeline |

`{network}` is `bluesky` or `mastodon`; anything else gets 404.

## For every route

- The `Host` must be `localhost`, an IP address, or listed in `FEDIVAN_HOSTNAMES`. Otherwise: 421.
- Forms sent from another site get 403.
- No answer allows reading from another site, and none contains an access detail.
- Timeline and account answers carry `Cache-Control: no-store`.

## `GET /api/timeline/{network}?cursor=…`

Without `cursor`, returns the newest page. The answer is always 200 when Fedivan itself worked, so the page
can tell a network's failure from its own server being stopped.

```ts
type TimelineAnswer =
  | { ok: true; page: Page; receivedAt: string }
  | { ok: false; reason: 'network_failed'; failure: Failure }
  | { ok: false; reason: 'not_connected' };
```

The server answers within 10 seconds, whatever the network does.

If this request itself fails, the page says that Fedivan is not answering. It does not blame a network.

## `POST /accounts?/connect`

| Field | Value |
|---|---|
| `network` | `bluesky` or `mastodon` |
| `identifier` | Bluesky handle, or Mastodon server. `@name@server` and a pasted address are accepted |
| `acceptBroadAccess` | `true`, only from the form shown after the warning |

Outcomes:

- Redirect to the network's sign-in page.
- The form again, with a message: unknown handle or server, network unreachable.
- The form again, with the broad access warning and a button to continue (FR-004).
- For Bluesky, when the page was not opened through `localhost` or `127.0.0.1`: an explanation that
  connecting must be done on the machine running Fedivan.

The return address is `http://127.0.0.1:{port}/connect/bluesky/callback` for Bluesky, and the address the
reader is using for Mastodon.

## `GET /connect/{network}/callback`

Redirects to `/` when connected. When the reader refused, or the sign-in is unknown or older than one hour,
redirects to `/accounts` with a message. The received parameters are not kept in the address or logged.

## `POST /accounts?/disconnect`

Field `network`. Always ends with the local data erased. If the network could not be told, the message says
so and links to where the reader can remove Fedivan themselves.
