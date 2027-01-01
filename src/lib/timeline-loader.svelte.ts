import {
  connectedNetworks,
  createTimeline,
  meetsKnown,
  networksToExtend,
  refreshMode,
  shownEntries,
  update,
  type TimelineEvent
} from './timeline/timeline.ts';
import type { Network, Page, TimelineAnswer } from './timeline/types.ts';

/** How long the other network waits for a slow one. */
const PATIENCE = 2_000;
const REFRESH_EVERY = 60_000;
/** Fedivan's server answers within 10 seconds, so silence beyond this means it is not there. */
const SERVER_LIMIT = 15_000;
const REFRESH_PAGES = 10;
const OLDER_ROUNDS = 5;
/** Loading older posts goes on until this many more show. */
const OLDER_ENTRIES = 20;

/** Fedivan's own server did not answer. No network is to blame. */
class ServerDownError extends Error {}

/** Asks Fedivan's server for posts and keeps the timeline of the page. The rules are in `timeline/`. */
export class TimelineLoader {
  timeline = $state.raw(createTimeline([]));
  /** Fedivan itself is not answering. */
  serverDown = $state(false);
  loadingOlder = $state(false);
  refreshing = $state(false);

  shown = $derived(shownEntries(this.timeline));
  /** New posts exist that can only be shown by starting again from the newest. */
  needsRestart = $derived(Object.values(this.timeline.networks).some((network) => network.gap));

  /** Replaced at each restart, which ends the requests of the previous one. */
  #run = new AbortController();
  #busy = new Set<Network>();
  #lastRefresh = 0;

  /** Loads the timeline and keeps it fresh. Returns what stops it. */
  start(networks: readonly Network[]): () => void {
    this.timeline = createTimeline(networks);
    this.#loadAll();

    const refreshIfDue = () => {
      const isDue = Date.now() - this.#lastRefresh >= REFRESH_EVERY;
      if (document.visibilityState === 'visible' && isDue) this.refresh();
    };
    const timer = setInterval(refreshIfDue, REFRESH_EVERY / 12);
    document.addEventListener('visibilitychange', refreshIfDue);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshIfDue);
      this.#run.abort();
    };
  }

  /** Looks for newer posts, and tries again what has failed. */
  refresh() {
    this.#lastRefresh = Date.now();
    for (const network of connectedNetworks(this.timeline)) void this.#refreshOne(network);
  }

  showNew() {
    if (!this.needsRestart) return this.#apply({ type: 'show_waiting' });
    this.#run.abort();
    this.#run = new AbortController();
    this.#busy.clear();
    this.loadingOlder = false;
    this.#apply({ type: 'restart' });
    this.#loadAll();
  }

  async loadOlder() {
    if (this.loadingOlder) return;
    const { signal } = this.#run;
    this.loadingOlder = true;
    const target = this.shown.length + OLDER_ENTRIES;
    for (let round = 0; round < OLDER_ROUNDS && this.shown.length < target; round++) {
      const networks = networksToExtend(this.timeline);
      if (networks.length === 0 || this.serverDown) break;
      await Promise.all(
        networks.map(async (network) => {
          const page = await this.#ask(network, this.timeline.networks[network]?.cursor, signal);
          if (page) this.#apply({ type: 'page', network, page });
        })
      );
      if (signal.aborted) return;
    }
    this.loadingOlder = false;
  }

  #apply(event: TimelineEvent) {
    this.timeline = update(this.timeline, event);
  }

  #loadAll() {
    const { signal } = this.#run;
    setTimeout(() => {
      if (signal.aborted) return;
      for (const network of connectedNetworks(this.timeline)) this.#apply({ type: 'slow', network });
    }, PATIENCE);
    this.refresh();
  }

  async #refreshOne(network: Network) {
    if (this.#busy.has(network)) return;
    const { signal } = this.#run;
    this.#busy.add(network);
    this.refreshing = true;

    const mode = refreshMode(this.timeline, network);
    if (mode === 'first_page') {
      const page = await this.#ask(network, undefined, signal);
      if (page) this.#apply({ type: 'page', network, page });
    } else if (mode === 'until_known') {
      await this.#readUntilKnown(network, signal);
    }

    if (signal.aborted) return;
    this.#busy.delete(network);
    this.refreshing = this.#busy.size > 0;
  }

  async #readUntilKnown(network: Network, signal: AbortSignal) {
    const pages: Page[] = [];
    let complete = false;
    while (!complete && pages.length < REFRESH_PAGES) {
      const page = await this.#ask(network, pages.at(-1)?.cursor, signal);
      // Nothing of a refresh that stopped halfway is used: it would hide what is missing.
      if (!page) return;
      pages.push(page);
      complete = meetsKnown(this.timeline, network, page);
    }
    this.#apply({ type: 'refreshed', network, pages, complete });
  }

  /** One page, or nothing once what went wrong is recorded. */
  async #ask(network: Network, cursor: string | undefined, signal: AbortSignal): Promise<Page | undefined> {
    let answer: TimelineAnswer;
    try {
      const query = cursor === undefined ? '' : `?${new URLSearchParams({ cursor })}`;
      const limit = AbortSignal.any([signal, AbortSignal.timeout(SERVER_LIMIT)]);
      const response = await fetch(`/api/timeline/${network}${query}`, { signal: limit });
      if (!response.ok) throw new ServerDownError();
      answer = await response.json();
    } catch {
      if (!signal.aborted) this.serverDown = true;
      return undefined;
    }
    if (signal.aborted) return undefined;
    this.serverDown = false;
    if (answer.ok) return answer.page;
    if (answer.reason === 'not_connected') this.#apply({ type: 'disconnected', network });
    else this.#apply({ type: 'failed', network, failure: answer.failure });
    return undefined;
  }
}
