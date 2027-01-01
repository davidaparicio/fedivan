import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { Fedivan, type Answer } from '../fakes/fedivan.ts';
import { FakeMastodon } from '../fakes/mastodon.ts';
import { manyPosts, T0 } from '../fixtures/mastodon.ts';

// The normal build, against specs/001-merged-timeline/contracts/http.md.

let fake: FakeMastodon;
let fedivan: Fedivan;
beforeEach(async () => {
  fake = await new FakeMastodon().start();
  fedivan = await new Fedivan({ 'social.test': fake.origin }).start();
});
afterEach(async () => {
  await fedivan.remove();
  await fake.stop();
});

const post = (action: string, form: Record<string, string>) => fedivan.request(`/accounts?/${action}`, { form });
const path = (address: string) => {
  const url = new URL(address);
  return url.pathname + url.search;
};

async function connect(): Promise<Answer> {
  const started = await post('connect', { network: 'mastodon', identifier: '@reader@social.test' });
  expect(started.status).toBe(303);
  return fedivan.request(path(fake.decide(started.headers.location!, 'allow')));
}

test('an unknown network is not found', async () => {
  for (const address of ['/api/timeline/x', '/connect/x/callback?state=1&code=1', '/api/timeline/constructor']) {
    expect((await fedivan.request(address)).status).toBe(404);
  }
  expect((await post('connect', { network: 'x', identifier: 'social.test' })).status).toBe(400);
  expect((await post('disconnect', { network: 'x' })).status).toBe(400);
});

test('without an account, the timeline says so', async () => {
  for (const network of ['mastodon', 'bluesky']) {
    const answer = await fedivan.request(`/api/timeline/${network}`);
    expect(answer.status).toBe(200);
    expect(JSON.parse(answer.body)).toEqual({ ok: false, reason: 'not_connected' });
  }
});

test('connecting leads to the network, back to the timeline, and survives a restart', async () => {
  fake.posts = manyPosts(45, T0, 1000);
  const back = await connect();
  expect(back.status).toBe(303);
  expect(back.headers.location).toBe('/');

  await fedivan.stop();
  await fedivan.start();
  const first = await fedivan.request('/api/timeline/mastodon');
  expect(first.headers['cache-control']).toBe('no-store');
  const { ok, page, receivedAt } = JSON.parse(first.body);
  expect(ok).toBe(true);
  expect(page.entries).toHaveLength(40);
  expect(Date.parse(receivedAt)).toBeGreaterThan(0);
  const second = JSON.parse((await fedivan.request(`/api/timeline/mastodon?cursor=${page.cursor}`)).body);
  expect(second.page.entries).toHaveLength(5);
});

test('the return address is the one the reader is using', async () => {
  const started = await fedivan.request('/accounts?/connect', {
    form: { network: 'mastodon', identifier: 'social.test' },
    headers: { Host: `192.168.1.20:${fedivan.port}`, Origin: `http://192.168.1.20:${fedivan.port}` }
  });
  const returnTo = new URL(started.headers.location!).searchParams.get('redirect_uri');
  expect(returnTo).toBe(`http://192.168.1.20:${fedivan.port}/connect/mastodon/callback`);
});

test.each([
  ['', /Type the address/],
  ['nowhere.test', /No server was found/],
  ['127.0.0.1', /No server was found/]
])('the address %j gives the form again, with a message', async (identifier, message) => {
  const answer = await post('connect', { network: 'mastodon', identifier });
  expect(answer.status).toBe(400);
  expect(answer.body).toMatch(message);
});

test('a server that is not Mastodon, and one that is down', async () => {
  const form = { network: 'mastodon', identifier: 'social.test' };
  fake.behaviour = 'nonsense';
  expect((await post('connect', form)).body).toMatch(/not as a Mastodon server/);
  fake.behaviour = 'broken';
  const answer = await post('connect', form);
  expect(answer.status).toBe(502);
  expect(answer.body).toMatch(/did not answer/);
  expect(answer.body).toContain('value="social.test"');
});

test('a refused or unknown return goes to the accounts, without what was received', async () => {
  const started = await post('connect', { network: 'mastodon', identifier: 'social.test' });
  const refused = await fedivan.request(path(fake.decide(started.headers.location!, 'deny')));
  expect(refused.headers.location).toBe('/accounts?network=mastodon&outcome=refused');
  expect((await fedivan.request(refused.headers.location!)).body).toMatch(/did not allow the access/);

  const unknown = await fedivan.request('/connect/mastodon/callback?state=guess&code=guess');
  expect(unknown.headers.location).toBe('/accounts?network=mastodon&outcome=expired');
  const bluesky = await fedivan.request('/connect/bluesky/callback?state=guess&code=guess');
  expect(bluesky.headers.location).toBe('/accounts?network=bluesky&outcome=expired');
});

test('a silent network still gets an answer within 10 seconds', async () => {
  await connect();
  fake.behaviour = 'silent';
  const began = Date.now();
  const answer = await fedivan.request('/api/timeline/mastodon');
  expect(Date.now() - began).toBeLessThan(10_000);
  expect(answer.status).toBe(200);
  expect(JSON.parse(answer.body)).toEqual({ ok: false, reason: 'network_failed', failure: { kind: 'unreachable' } });
});

test('disconnecting erases the account, and says when the network could not be told', async () => {
  await connect();
  expect((await post('disconnect', { network: 'mastodon' })).body).toMatch(/is disconnected/);
  expect(fake.tokens.size).toBe(0);

  await connect();
  fake.behaviour = 'broken';
  const answer = await post('disconnect', { network: 'mastodon' });
  expect(answer.status).toBe(200);
  expect(answer.body).toContain('https://social.test/oauth/authorized_applications');
  const stored = JSON.parse(await readFile(join(fedivan.dataDir, 'fedivan.json'), 'utf8'));
  expect(stored).toEqual({ version: 1, accounts: {}, pending: [] });
});

test('no answer contains an access detail', async () => {
  fake.posts = manyPosts(3, T0, 1000);
  const started = await post('connect', { network: 'mastodon', identifier: 'social.test' });
  const answers = [await connect()];
  for (const address of ['/', '/accounts', '/__data.json', '/accounts/__data.json', '/api/timeline/mastodon']) {
    answers.push(await fedivan.request(address));
  }
  fake.behaviour = 'broken';
  answers.push(await fedivan.request('/api/timeline/mastodon'), await post('disconnect', { network: 'mastodon' }));
  const everything = JSON.stringify(answers);
  for (const secret of fake.secrets) expect(everything).not.toContain(secret);
  // The client's public identifier is part of the sign-in address. Nothing else may be.
  for (const secret of fake.secrets.filter((s) => !s.startsWith('client-') || s.startsWith('client-secret'))) {
    expect(started.headers.location).not.toContain(secret);
  }
});
