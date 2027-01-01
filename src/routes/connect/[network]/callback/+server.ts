import { error, redirect } from '@sveltejs/kit';
import { log } from '#lib/server/log.ts';
import { getNetwork, isNetwork } from '#lib/server/networks/index.ts';
import { NetworkError } from '#lib/server/networks/types.ts';
import type { RequestHandler } from './$types';

/** Always ends with a redirect, so the parameters received do not stay in the address. */
export const GET: RequestHandler = async ({ params, url, route }) => {
  if (!isNetwork(params.network)) error(404, 'Unknown network');
  const network = await getNetwork(params.network);

  let outcome: string;
  try {
    outcome = network ? (await network.finishConnection(url.searchParams)).result : 'expired';
  } catch (cause) {
    if (!(cause instanceof NetworkError)) throw cause;
    log('warn', 'network_failed', { route: route.id, network: params.network, kind: cause.failure.kind });
    outcome = 'unreachable';
  }
  redirect(303, outcome === 'connected' ? '/' : `/accounts?network=${params.network}&outcome=${outcome}`);
};
