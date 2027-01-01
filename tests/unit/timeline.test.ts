import { describe, expect, test } from 'vitest';
import {
  createTimeline,
  meetsKnown,
  networksToExtend,
  refreshMode,
  shownEntries,
  update,
  type TimelineEvent,
  type TimelineState
} from '../../src/lib/timeline/timeline.ts';
import type { Network } from '../../src/lib/timeline/types.ts';
import { entry, page } from '../fixtures/entries.ts';

const both: Network[] = ['bluesky', 'mastodon'];
const play = (state: TimelineState, ...events: TimelineEvent[]) => events.reduce(update, state);
const shown = (state: TimelineState) => shownEntries(state).map((e) => e.key.replace('luesky', '').replace('astodon', ''));
const range = (from: number, count: number) => Array.from({ length: count }, (_, i) => from - i);

describe('showing', () => {
  test('nothing shows while a network has not answered, then both are mixed', () => {
    let state = play(createTimeline(both), { type: 'page', network: 'bluesky', page: page('bluesky', [9, 7, 5]) });
    expect(shown(state)).toEqual([]);
    state = play(state, { type: 'page', network: 'mastodon', page: page('mastodon', [8, 6]) });
    expect(shown(state)).toEqual(['b:9', 'm:8', 'b:7', 'm:6', 'b:5']);
  });

  test('a slow network is no longer waited for, and what it brings later waits for the reader', () => {
    let state = play(
      createTimeline(both),
      { type: 'page', network: 'bluesky', page: page('bluesky', [9, 7]) },
      { type: 'slow', network: 'mastodon' }
    );
    expect(shown(state)).toEqual(['b:9', 'b:7']);
    state = play(state, { type: 'page', network: 'mastodon', page: page('mastodon', [8]) });
    expect(shown(state)).toEqual(['b:9', 'b:7']);
    expect(state.waiting.size).toBe(1);
  });

  test('a failed network is marked, keeps its posts, and never counts as complete', () => {
    const state = play(
      createTimeline(both),
      { type: 'page', network: 'mastodon', page: page('mastodon', [8], 'c') },
      { type: 'page', network: 'bluesky', page: page('bluesky', [9, 7, 5]) },
      { type: 'failed', network: 'mastodon', failure: { kind: 'unreachable' } }
    );
    expect(shown(state)).toEqual(['b:9', 'm:8', 'b:7', 'b:5']);
    expect(state.networks.mastodon).toMatchObject({ phase: 'failed', failure: { kind: 'unreachable' }, exhausted: false });
  });
});

describe('older posts', () => {
  test('50 posts on one network against 2 on the other leave no gap', () => {
    // Bluesky: 100 posts, one a minute, in pages of 20. Mastodon: two posts, far apart.
    let state = play(
      createTimeline(both),
      { type: 'page', network: 'bluesky', page: page('bluesky', range(1000, 20), 'c1') },
      { type: 'page', network: 'mastodon', page: page('mastodon', [999.5, 940.5], 'c1') }
    );
    // The second Mastodon post is loaded but must not show: Bluesky may still have posts above it.
    expect(shown(state)).toHaveLength(21);
    expect(shown(state)).not.toContain('m:940.5');
    expect(networksToExtend(state)).toContain('bluesky');

    for (let i = 1; i < 5; i++) {
      const before = shown(state);
      const cursor = i < 4 ? `c${i + 1}` : undefined;
      state = play(state, { type: 'page', network: 'bluesky', page: page('bluesky', range(1000 - i * 20, 20), cursor) });
      expect(shown(state).slice(0, before.length)).toEqual(before);
      expect(state.waiting.size).toBe(0);
    }
    state = play(state, { type: 'page', network: 'mastodon', page: page('mastodon', []) });
    expect(shown(state)).toHaveLength(102);
    expect(shown(state).indexOf('m:940.5')).toBe(shown(state).indexOf('b:941') + 1);
  });

  test('when one network runs out, the other goes on', () => {
    let state = play(
      createTimeline(both),
      { type: 'page', network: 'bluesky', page: page('bluesky', [9]) },
      { type: 'page', network: 'mastodon', page: page('mastodon', [8, 7], 'c') }
    );
    expect(networksToExtend(state)).toEqual(['mastodon']);
    state = play(state, { type: 'page', network: 'mastodon', page: page('mastodon', [6, 5]) });
    expect(shown(state)).toEqual(['b:9', 'm:8', 'm:7', 'm:6', 'm:5']);
    expect(networksToExtend(state)).toEqual([]);
  });

  test('an older page with a post that belongs higher never inserts it above what is shown', () => {
    const state = play(
      createTimeline(['mastodon']),
      { type: 'page', network: 'mastodon', page: page('mastodon', [9, 8, 7], 'c') },
      { type: 'page', network: 'mastodon', page: page('mastodon', [8.5, 6, 5], 'd') }
    );
    expect(shown(state)).toEqual(['m:9', 'm:8', 'm:7', 'm:6', 'm:5']);
    expect([...state.waiting]).toEqual(['mastodon:8.5']);
    expect(shown(play(state, { type: 'show_waiting' }))).toEqual(['m:9', 'm:8.5', 'm:8', 'm:7', 'm:6', 'm:5']);
  });

  test('an empty page that is not the end does not let the other network run ahead', () => {
    const state = play(
      createTimeline(both),
      { type: 'page', network: 'bluesky', page: page('bluesky', [9]) },
      { type: 'page', network: 'mastodon', page: page('mastodon', [], 'c') }
    );
    expect(shown(state)).toEqual([]);
    expect(networksToExtend(state)).toEqual(['mastodon']);
  });
});

describe('refreshing', () => {
  const loaded = play(createTimeline(['mastodon']), {
    type: 'page',
    network: 'mastodon',
    page: page('mastodon', [9, 8, 7], 'c')
  });

  test('new posts wait until the reader asks for them', () => {
    const fresh = page('mastodon', [11, 10, 9, 8], 'x');
    expect(meetsKnown(loaded, 'mastodon', fresh)).toBe(true);
    const state = play(loaded, { type: 'refreshed', network: 'mastodon', pages: [fresh], complete: true });
    expect(shown(state)).toEqual(['m:9', 'm:8', 'm:7']);
    expect(state.waiting.size).toBe(2);
    // Older posts still continue from where they were.
    expect(state.networks.mastodon?.cursor).toBe('c');
    expect(shown(play(state, { type: 'show_waiting' }))).toEqual(['m:11', 'm:10', 'm:9', 'm:8', 'm:7']);
  });

  test('the same share received twice shows once, with its current content and the same place', () => {
    const edited = { ...entry('mastodon', 99, '8', 'Edited') };
    const state = play(loaded, {
      type: 'refreshed',
      network: 'mastodon',
      pages: [{ entries: [edited], cursor: 'x', skipped: 0 }],
      complete: true
    });
    expect(shown(state)).toEqual(['m:9', 'm:8', 'm:7']);
    expect(shownEntries(state)[1]?.post.text).toEqual([{ type: 'text', text: 'Edited' }]);
    expect(state.waiting.size).toBe(0);
  });

  test('a refresh that cannot reach known posts announces a restart, not a hidden gap', () => {
    const far = page('mastodon', range(600, 40), 'x');
    expect(meetsKnown(loaded, 'mastodon', far)).toBe(false);
    const state = play(loaded, { type: 'refreshed', network: 'mastodon', pages: [far], complete: false });
    expect(shown(state)).toEqual(['m:9', 'm:8', 'm:7']);
    expect(state.waiting.size).toBe(0);
    expect(state.networks.mastodon?.gap).toBe(true);
    expect(refreshMode(state, 'mastodon')).toBe('restart_needed');
    const restarted = play(state, { type: 'restart' });
    expect(restarted).toEqual(createTimeline(['mastodon']));
  });

  test('a page older than every known post meets them, even if they were all deleted', () => {
    expect(meetsKnown(loaded, 'mastodon', page('mastodon', [12, 8.5], 'x'))).toBe(true);
  });

  test('a network that was still preparing its timeline is read again from the start', () => {
    const preparing = play(createTimeline(both), 
      { type: 'page', network: 'mastodon', page: page('mastodon', [], undefined, { incomplete: true }) },
      { type: 'page', network: 'bluesky', page: page('bluesky', [9]) }
    );
    expect(shown(preparing)).toEqual(['b:9']);
    expect(refreshMode(preparing, 'mastodon')).toBe('first_page');
  });
});

describe('disconnecting', () => {
  test('the posts of the network go, and the other network stays', () => {
    const state = play(
      createTimeline(both),
      { type: 'page', network: 'bluesky', page: page('bluesky', [9, 7], 'c') },
      { type: 'page', network: 'mastodon', page: page('mastodon', [8, 6, 5]) },
      { type: 'disconnected', network: 'bluesky' }
    );
    expect(shown(state)).toEqual(['m:8', 'm:6', 'm:5']);
    expect(Object.keys(state.networks)).toEqual(['mastodon']);
  });

  test('a late answer from a network that is gone changes nothing', () => {
    const state = play(createTimeline(both), { type: 'disconnected', network: 'bluesky' });
    expect(play(state, { type: 'page', network: 'bluesky', page: page('bluesky', [9]) })).toBe(state);
  });
});
