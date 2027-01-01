import type { Store } from '../../store.ts';
import type { NetworkModule } from '../types.ts';
import { disconnect, finishConnection, startConnection } from './auth.ts';
import { fetchPage } from './client.ts';

export function createMastodon(store: Store): NetworkModule {
  return {
    network: 'mastodon',
    startConnection: (input) => startConnection(store, input),
    finishConnection: (params) => finishConnection(store, params),
    fetchPage: (cursor, signal) => fetchPage(store, cursor, signal),
    disconnect: () => disconnect(store)
  };
}
