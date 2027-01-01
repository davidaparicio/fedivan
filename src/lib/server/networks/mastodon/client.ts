import type { Page } from '../../../timeline/types.ts';
import type { Store } from '../../store.ts';
import { NetworkError, NotConnectedError } from '../types.ts';
import { call } from './http.ts';
import { normalizePage } from './normalize.ts';

/** The most Mastodon gives at once. */
const PAGE_SIZE = '40';

export async function fetchPage(store: Store, cursor: string | undefined, signal: AbortSignal): Promise<Page> {
  const account = store.accounts().mastodon;
  if (!account) throw new NotConnectedError();
  const { server, token } = account;
  if (!token) throw new NetworkError({ kind: 'needs_reconnect' });

  const query = new URLSearchParams({ limit: PAGE_SIZE });
  if (cursor) query.set('max_id', cursor);
  const answer = await call(server, `/api/v1/timelines/home?${query}`, { signal, token });

  // User Story 2 tells the reasons apart (T047). Until then, every problem is the same one.
  const isPreparing = answer.status === 206;
  if ((answer.status !== 200 && !isPreparing) || !Array.isArray(answer.body)) {
    throw new NetworkError({ kind: 'unreachable' });
  }

  const page: Page = normalizePage(answer.body, server, Date.now());
  const next = nextCursor(answer.headers.get('link'), answer.body);
  if (next) page.cursor = next;
  if (isPreparing) page.incomplete = true;
  return page;
}

/** Only the identifier is taken from the address the server gives, never the address. */
function nextCursor(link: string | null, statuses: unknown[]): string | undefined {
  // An empty page is the end, even if an address comes with it.
  if (statuses.length === 0) return undefined;
  const address = link?.match(/<([^>]+)>\s*;\s*rel="?next"?/)?.[1];
  const fromLink = address && URL.canParse(address) ? new URL(address).searchParams.get('max_id') : undefined;
  if (fromLink) return fromLink;
  const id = (statuses.at(-1) as { id?: unknown } | null)?.id;
  return typeof id === 'string' ? id : undefined;
}
