import type { Network } from '../../timeline/types.ts';
import { openStore } from '../store.ts';
import { createMastodon } from './mastodon/index.ts';
import type { NetworkModule } from './types.ts';

/** The modules that exist. Bluesky joins once its sign-in is proven (T003, then T034 to T037). */
const create: Partial<Record<Network, typeof createMastodon>> = { mastodon: createMastodon };

const modules = new Map<Network, NetworkModule>();

export const isNetwork = (name: string | undefined): name is Network => name === 'bluesky' || name === 'mastodon';

export const isSupported = (network: Network) => create[network] !== undefined;

/** Nothing for a network Fedivan cannot read yet. */
export async function getNetwork(network: Network): Promise<NetworkModule | undefined> {
  const factory = create[network];
  if (factory && !modules.has(network)) modules.set(network, factory(await openStore()));
  return modules.get(network);
}
