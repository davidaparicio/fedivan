import { fail, redirect } from '@sveltejs/kit';
import { listAccounts } from '#lib/server/accounts.ts';
import { log } from '#lib/server/log.ts';
import { getNetwork, isNetwork } from '#lib/server/networks/index.ts';
import { NetworkError, type StartResult } from '#lib/server/networks/types.ts';
import { openStore } from '#lib/server/store.ts';
import type { Network } from '#lib/timeline/types.ts';
import type { Actions, PageServerLoad } from './$types';

export type Problem = 'empty' | 'not_found' | 'not_supported' | 'unreachable' | 'refused' | 'expired';

export const load: PageServerLoad = async ({ url }) => {
  // Set by the return from a network's sign-in page. Only known words are passed on.
  const network = url.searchParams.get('network') ?? undefined;
  const outcome = (['refused', 'expired', 'unreachable'] as const).find((o) => o === url.searchParams.get('outcome'));
  return {
    accounts: await listAccounts(),
    returned: isNetwork(network) && outcome ? { network, problem: outcome satisfies Problem } : undefined
  };
};

async function readNetwork(request: Request) {
  const form = await request.formData();
  const name = form.get('network');
  const network: Network | undefined = typeof name === 'string' && isNetwork(name) ? name : undefined;
  return { form, network };
}

export const actions: Actions = {
  connect: async ({ request, url, route }) => {
    const { form, network } = await readNetwork(request);
    if (!network) return fail(400);
    const identifier = String(form.get('identifier') ?? '').trim();
    const refuse = (status: number, problem: Problem) =>
      fail(status, { action: 'connect' as const, network, identifier, problem });

    const module = await getNetwork(network);
    if (!module) return refuse(400, 'not_supported');
    if (!identifier) return refuse(400, 'empty');

    let started: StartResult;
    try {
      started = await module.startConnection({
        identifier,
        returnTo: `${url.origin}/connect/${network}/callback`,
        acceptBroadAccess: form.get('acceptBroadAccess') === 'true'
      });
    } catch (cause) {
      if (!(cause instanceof NetworkError)) throw cause;
      log('warn', 'network_failed', { route: route.id, network, kind: cause.failure.kind });
      return refuse(502, 'unreachable');
    }
    if (started.result === 'redirect') redirect(303, started.url, { external: [new URL(started.url).origin] });
    // Only Bluesky can answer `broad_access_needed`. Its warning comes with its module (T035, T039).
    return refuse(400, started.result === 'invalid' ? started.reason : 'not_supported');
  },

  disconnect: async ({ request, route }) => {
    const { network } = await readNetwork(request);
    if (!network) return fail(400);
    // Read first: nothing is left to tell where to go once the account is erased.
    const server = (await openStore()).accounts().mastodon?.server;
    try {
      await (await getNetwork(network))?.disconnect();
    } catch (cause) {
      if (!(cause instanceof NetworkError)) throw cause;
      log('warn', 'network_failed', { route: route.id, network, kind: cause.failure.kind });
      const removeAt = network === 'mastodon' && server ? `https://${server}/oauth/authorized_applications` : undefined;
      return { action: 'disconnect' as const, network, told: false, removeAt };
    }
    return { action: 'disconnect' as const, network, told: true };
  }
};
