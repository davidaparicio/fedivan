import { compare, isAbove, positionOf, type Position } from './order.ts';
import type { Entry, Failure, Network, Page } from './types.ts';

// The rules are in specs/001-merged-timeline/data-model.md, "Timeline state in the page".
// Everything here takes a state and returns a new one. Nothing here knows about the page or the server.

/** `slow` only means "do not wait for the first answer any longer". Recovery comes with User Story 2. */
export type Phase = 'loading' | 'ready' | 'slow' | 'failed';

export interface NetworkState {
  phase: Phase;
  /** Why, when `failed`. */
  failure?: Failure;
  /** Where older posts continue. */
  cursor?: string;
  /** The network has no older posts. */
  exhausted: boolean;
  /** Where the unbroken run of loaded entries ends. */
  reached?: Position;
  /** The network was still preparing the timeline, so its first page must be loaded again. */
  incomplete: boolean;
  /** Posts that could not even be placed. */
  skipped: number;
  /** A refresh could not reach known entries. Showing new posts then restarts the timeline. */
  gap: boolean;
}

export interface TimelineState {
  networks: Partial<Record<Network, NetworkState>>;
  /** Every loaded entry, by key. */
  entries: ReadonlyMap<string, Entry>;
  /** The last place shown. It only moves down. */
  floor?: Position;
  /** Keys of entries found but not yet shown. */
  waiting: ReadonlySet<string>;
}

export type TimelineEvent =
  /** The first page of a network, or the page after its cursor. */
  | { type: 'page'; network: Network; page: Page }
  /** Everything a refresh read, from the newest entry down. `complete` if it reached known entries. */
  | { type: 'refreshed'; network: Network; pages: Page[]; complete: boolean }
  | { type: 'slow'; network: Network }
  | { type: 'failed'; network: Network; failure: Failure }
  | { type: 'show_waiting' }
  | { type: 'restart' }
  | { type: 'disconnected'; network: Network };

const newNetwork = (): NetworkState => ({
  phase: 'loading',
  exhausted: false,
  incomplete: false,
  skipped: 0,
  gap: false
});

export function createTimeline(networks: readonly Network[]): TimelineState {
  return {
    networks: Object.fromEntries(networks.map((network) => [network, newNetwork()])),
    entries: new Map(),
    waiting: new Set()
  };
}

export function connectedNetworks(state: TimelineState): Network[] {
  return Object.keys(state.networks) as Network[];
}

export function update(state: TimelineState, event: TimelineEvent): TimelineState {
  if (event.type === 'restart') return createTimeline(connectedNetworks(state));
  if (event.type === 'show_waiting') return { ...state, waiting: new Set() };

  const current = state.networks[event.network];
  // An answer that arrives after the account is gone.
  if (!current) return state;

  switch (event.type) {
    case 'disconnected':
      return lowerFloor(withoutNetwork(state, event.network));
    case 'slow':
      if (current.phase !== 'loading') return state;
      return lowerFloor(withNetwork(state, event.network, { ...current, phase: 'slow' }));
    case 'failed':
      return lowerFloor(withNetwork(state, event.network, { ...current, phase: 'failed', failure: event.failure }));
    case 'page': {
      const next = withNetwork(state, event.network, afterPage(current, event.page));
      return lowerFloor(withEntries(next, event.page.entries));
    }
    case 'refreshed': {
      const answered: NetworkState = { ...current, phase: 'ready', failure: undefined };
      if (!event.complete) {
        // Counting these would announce posts while hiding that others are missing.
        return lowerFloor(withNetwork(state, event.network, { ...answered, gap: true }));
      }
      // Not added: a refresh reads the newest posts again, and would count the same ones each time.
      answered.skipped = Math.max(current.skipped, event.pages.reduce((sum, page) => sum + page.skipped, 0));
      const next = withNetwork(state, event.network, answered);
      return lowerFloor(withEntries(next, event.pages.flatMap((page) => page.entries)));
    }
  }
}

function afterPage(current: NetworkState, page: Page): NetworkState {
  const last = page.entries.at(-1);
  return {
    phase: 'ready',
    cursor: page.cursor,
    exhausted: page.cursor === undefined,
    // The network's own last entry: what comes after it in the network's order is what is not loaded yet.
    reached: last ? positionOf(last) : current.reached,
    incomplete: page.incomplete === true,
    skipped: current.skipped + page.skipped,
    gap: false
  };
}

const withNetwork = (state: TimelineState, network: Network, next: NetworkState): TimelineState => ({
  ...state,
  networks: { ...state.networks, [network]: next }
});

function withoutNetwork(state: TimelineState, network: Network): TimelineState {
  const { [network]: _, ...networks } = state.networks;
  const entries = new Map([...state.entries].filter(([, entry]) => entry.network !== network));
  return { networks, entries, floor: state.floor, waiting: new Set([...state.waiting].filter((key) => entries.has(key))) };
}

/** Adds entries. One that would land among those already shown waits instead. */
function withEntries(state: TimelineState, added: readonly Entry[]): TimelineState {
  const entries = new Map(state.entries);
  const waiting = new Set(state.waiting);
  for (const entry of added) {
    const known = entries.get(entry.key);
    if (known) {
      // The current content, at the place it already has.
      entries.set(entry.key, { ...entry, sortTime: known.sortTime });
      continue;
    }
    entries.set(entry.key, entry);
    if (state.floor && !isAbove(state.floor, entry)) waiting.add(entry.key);
  }
  return { ...state, entries, waiting };
}

/** Moves the floor as far down as is safe: no healthy network may still deliver an entry above it. */
function lowerFloor(state: TimelineState): TimelineState {
  const networks = Object.values(state.networks);
  if (networks.some((n) => n.phase === 'loading')) return state;

  const limits = networks.filter((n) => n.phase === 'ready' && !n.exhausted);
  let floor: Position | undefined;
  if (limits.length > 0) {
    for (const { reached } of limits) {
      // Nothing is known yet about how far this network goes.
      if (!reached) return state;
      if (!floor || isAbove(reached, floor)) floor = reached;
    }
  } else {
    for (const entry of state.entries.values()) if (!floor || isAbove(floor, entry)) floor = positionOf(entry);
  }
  if (!floor || (state.floor && !isAbove(state.floor, floor))) return state;
  return { ...state, floor };
}

/** The entries to show, newest first. */
export function shownEntries(state: TimelineState): Entry[] {
  const { floor, waiting } = state;
  if (!floor) return [];
  return [...state.entries.values()]
    .filter((entry) => !isAbove(floor, entry) && !waiting.has(entry.key))
    .sort(compare);
}

/** How a refresh of this network must be done: from the start, or down to known entries. */
export function refreshMode(state: TimelineState, network: Network): 'first_page' | 'until_known' | 'restart_needed' {
  const current = state.networks[network];
  if (!current?.reached || current.incomplete) return 'first_page';
  return current.gap ? 'restart_needed' : 'until_known';
}

/** True if a page read by a refresh meets what is already loaded, so nothing is missing in between. */
export function meetsKnown(state: TimelineState, network: Network, page: Page): boolean {
  if (page.cursor === undefined) return true;
  if (page.entries.some((entry) => state.entries.has(entry.key))) return true;
  const last = page.entries.at(-1);
  if (!last) return false;
  // Every known entry of this page may have been deleted since.
  return [...state.entries.values()].some((entry) => entry.network === network && isAbove(entry, last));
}

/**
 * The networks to ask for older posts: the one that holds the floor up, and any that has little left below it.
 * Empty when there is nothing older to ask for.
 */
export function networksToExtend(state: TimelineState, reserve = 20): Network[] {
  const open = connectedNetworks(state).filter((network) => {
    const n = state.networks[network]!;
    return n.phase === 'ready' && !n.exhausted;
  });
  const { floor } = state;
  return open.filter((network) => {
    const { reached } = state.networks[network]!;
    if (!floor || !reached || !isAbove(floor, reached)) return true;
    let below = 0;
    for (const entry of state.entries.values()) if (entry.network === network && isAbove(floor, entry)) below++;
    return below < reserve;
  });
}
