import { expect, test } from 'vitest';
import { compare } from '../../src/lib/timeline/order.ts';
import type { Entry } from '../../src/lib/timeline/types.ts';
import { entry } from '../fixtures/entries.ts';

/** The same "random" numbers at each run. */
function random(seed: number) {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647;
}

function shuffle<T>(items: T[], next: () => number): T[] {
  return items
    .map((item) => ({ item, at: next() }))
    .sort((a, b) => a.at - b.at)
    .map(({ item }) => item);
}

test('300 posts from both networks come out newest first, whatever the order they arrived in (SC-003)', () => {
  const next = random(7);
  const entries: Entry[] = Array.from({ length: 300 }, (_, i) =>
    entry(i % 3 === 0 ? 'mastodon' : 'bluesky', Math.floor(next() * 120), `post-${i}`)
  );
  const expected = [...entries].sort(compare).map((e) => e.key);
  for (let i = 1; i < expected.length; i++) {
    const [above, below] = [entries.find((e) => e.key === expected[i - 1])!, entries.find((e) => e.key === expected[i])!];
    expect(Date.parse(above.sortTime)).toBeGreaterThanOrEqual(Date.parse(below.sortTime));
  }
  for (let round = 0; round < 20; round++) {
    expect(shuffle(entries, next).sort(compare).map((e) => e.key)).toEqual(expected);
  }
});

test('equal times are settled by network, then by identifier', () => {
  const entries = [entry('mastodon', 1, 'a'), entry('bluesky', 1, 'b'), entry('bluesky', 1, 'a')];
  expect(entries.sort(compare).map((e) => e.key)).toEqual(['bluesky:a', 'bluesky:b', 'mastodon:a']);
});

test('times written differently are compared as times', () => {
  const earlier = { ...entry('mastodon', 0, 'a'), sortTime: '2026-12-31T12:00:00Z' };
  const later = { ...entry('mastodon', 0, 'b'), sortTime: '2026-12-31T12:00:00.500Z' };
  expect([earlier, later].sort(compare)[0]).toBe(later);
});
