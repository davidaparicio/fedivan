import { NETWORKS, type Network } from '../timeline/types.ts';
import { isSupported } from './networks/index.ts';
import { openStore, type AccountState } from './store.ts';

/** What the page may know about an account. No access detail is in here. */
export interface AccountView {
  network: Network;
  /** False while Fedivan cannot read this network yet. */
  supported: boolean;
  account?: { handle: string; state: AccountState };
}

export async function listAccounts(): Promise<AccountView[]> {
  const { bluesky, mastodon } = (await openStore()).accounts();
  const found: Record<Network, AccountView['account']> = {
    bluesky: bluesky && { handle: bluesky.handle, state: bluesky.state },
    mastodon: mastodon && { handle: `${mastodon.acct}@${mastodon.server}`, state: mastodon.state }
  };
  return NETWORKS.map((network) => ({ network, supported: isSupported(network), account: found[network] }));
}
