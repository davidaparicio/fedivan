import { error, json } from '@sveltejs/kit';
import { log } from '#lib/server/log.ts';
import { getNetwork, isNetwork } from '#lib/server/networks/index.ts';
import { NetworkError, NotConnectedError } from '#lib/server/networks/types.ts';
import type { TimelineAnswer } from '#lib/timeline/types.ts';
import type { RequestHandler } from './$types';

/** Fedivan answers within 10 seconds, whatever the network does. The rest is time to send the answer. */
const LIMIT = 9_500;

export const GET: RequestHandler = async ({ params, url, route }) => {
  if (!isNetwork(params.network)) error(404, 'Unknown network');
  const answer = (value: TimelineAnswer) => json(value);

  const network = await getNetwork(params.network);
  if (!network) return answer({ ok: false, reason: 'not_connected' });
  try {
    const page = await network.fetchPage(url.searchParams.get('cursor') || undefined, AbortSignal.timeout(LIMIT));
    return answer({ ok: true, page, receivedAt: new Date().toISOString() });
  } catch (cause) {
    if (cause instanceof NotConnectedError) return answer({ ok: false, reason: 'not_connected' });
    if (!(cause instanceof NetworkError)) throw cause;
    log('warn', 'network_failed', { route: route.id, network: params.network, kind: cause.failure.kind });
    return answer({ ok: false, reason: 'network_failed', failure: cause.failure });
  }
};
