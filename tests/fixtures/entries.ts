import type { Entry, Network, Page } from '../../src/lib/timeline/types.ts';

// Entries in Fedivan's common shape, for the timeline rules.

/** `at` is in minutes: a bigger number is newer. */
export function entry(network: Network, at: number, id = `${at}`, text = 'Hello'): Entry {
  const time = new Date(Date.UTC(2026, 11, 31) + at * 60_000).toISOString();
  return {
    key: `${network}:${id}`,
    network,
    sortTime: time,
    post: {
      id,
      url: `https://${network}.test/${id}`,
      author: { name: 'Ana', handle: 'ana.test' },
      publishedAt: time,
      text: [{ type: 'text', text }],
      media: [],
      isPublic: true
    }
  };
}

export function page(network: Network, times: number[], cursor?: string, extra: Partial<Page> = {}): Page {
  return { entries: times.map((at) => entry(network, at)), cursor, skipped: 0, ...extra };
}
