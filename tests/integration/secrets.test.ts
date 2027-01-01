import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { Fedivan } from '../fakes/fedivan.ts';
import { FakeMastodon } from '../fakes/mastodon.ts';
import { manyPosts, T0 } from '../fixtures/mastodon.ts';

// SC-008 and FR-005. Bluesky joins this test with its module.

test('after connecting, reading, failing and disconnecting, no access detail is left on disk or in the logs', async () => {
  const fake = await new FakeMastodon().start();
  const fedivan = await new Fedivan({ 'social.test': fake.origin }).start();
  const states: string[] = [];
  const connect = async (decision: 'allow' | 'deny') => {
    const form = { network: 'mastodon', identifier: 'social.test' };
    const { headers } = await fedivan.request('/accounts?/connect', { form });
    states.push(new URL(headers.location!).searchParams.get('state')!);
    const back = new URL(fake.decide(headers.location!, decision));
    return fedivan.request(back.pathname + back.search);
  };
  const disk = async () => {
    const names = await readdir(fedivan.dataDir, { recursive: true });
    return (await Promise.all(names.map((name) => readFile(join(fedivan.dataDir, name), 'utf8')))).join('\n');
  };

  try {
    fake.posts = manyPosts(3, T0, 1000, 'Private words');
    await connect('deny');
    await connect('allow');
    await fedivan.request('/api/timeline/mastodon');
    // The search below is only worth something if it finds secrets while they are there.
    expect(await disk()).toContain([...fake.tokens][0]);
    expect(await disk()).not.toContain('Private words');

    for (const behaviour of ['broken', 'nonsense', 'refusing', 'limiting', 'redirecting'] as const) {
      fake.behaviour = behaviour;
      await fedivan.request('/api/timeline/mastodon?cursor=123');
    }
    // A sign-in that fails halfway.
    fake.behaviour = 'normal';
    fake.reader = {};
    await connect('allow');
    await fedivan.request('/accounts?/disconnect', { form: { network: 'mastodon' } });
    await fedivan.stop();

    expect(fedivan.logs).toContain('network_failed');
    expect(fake.secrets.length).toBeGreaterThan(8);
    for (const where of [await disk(), fedivan.logs]) {
      for (const secret of [...fake.secrets, ...states]) expect(where).not.toContain(secret);
    }
    // Nor anything else about the reader.
    for (const word of ['social.test', 'Private words', 'cursor', 'state=']) expect(fedivan.logs).not.toContain(word);
  } finally {
    await fedivan.remove();
    await fake.stop();
  }
});
