import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createMastodon } from '../../src/lib/server/networks/mastodon/index.ts';
import { readServerName } from '../../src/lib/server/networks/mastodon/address.ts';
import { NetworkError, NotConnectedError, type NetworkModule } from '../../src/lib/server/networks/types.ts';
import { Store } from '../../src/lib/server/store.ts';
import { FakeMastodon } from '../fakes/mastodon.ts';
import { edgeCases, manyPosts, T0 } from '../fixtures/mastodon.ts';

const realFetch = globalThis.fetch;
const returnTo = 'http://127.0.0.1:4455/connect/mastodon/callback';

let fake: FakeMastodon;
let other: FakeMastodon;
let dir: string;
let store: Store;
let mastodon: NetworkModule;
/** Hosts called, including those that do not exist. */
let hosts: string[];

beforeEach(async () => {
  fake = await new FakeMastodon().start();
  other = await new FakeMastodon().start();
  dir = await mkdtemp(join(tmpdir(), 'fedivan-mastodon-'));
  store = await Store.open(dir);
  mastodon = createMastodon(store);
  hosts = [];
  const routes: Record<string, string> = { 'social.test': fake.origin, 'other.test': other.origin };
  vi.stubGlobal('fetch', async (address: string, init: RequestInit) => {
    const url = new URL(address);
    hosts.push(url.host);
    expect(url.protocol).toBe('https:');
    if (!routes[url.host]) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } });
    return realFetch(routes[url.host] + url.pathname + url.search, init);
  });
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await fake.stop();
  await other.stop();
  await rm(dir, { recursive: true });
});

const start = (identifier = 'social.test') =>
  mastodon.startConnection({ identifier, returnTo, acceptBroadAccess: false });

async function signInAddress(identifier?: string) {
  const started = await start(identifier);
  if (started.result !== 'redirect') throw new Error(`Not started: ${JSON.stringify(started)}`);
  return started.url;
}

async function connect(server = fake, identifier = 'social.test') {
  const back = server.decide(await signInAddress(identifier), 'allow');
  return mastodon.finishConnection(new URL(back).searchParams);
}

const read = (cursor?: string) => mastodon.fetchPage(cursor, AbortSignal.timeout(5000));
const stored = () => readFile(join(dir, 'fedivan.json'), 'utf8');

/** What a promise throws, checked to be a network failure that quotes nothing. */
async function failure(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason
  );
  expect(error).toBeInstanceOf(NetworkError);
  const visible = String((error as Error).stack) + JSON.stringify(error) + String((error as Error).cause);
  for (const secret of [...fake.secrets, 'social.test']) expect(visible).not.toContain(secret);
  return (error as NetworkError).failure;
}

describe('the server the reader types', () => {
  test.each([
    'social.test',
    ' Social.Test ',
    '@ana@social.test',
    'ana@social.test',
    'https://social.test',
    'https://social.test/@ana/123?x=1',
    'http://social.test/home',
    'social.test/@ana',
    'social.test.'
  ])('%j is understood', (typed) => expect(readServerName(typed)).toBe('social.test'));

  test('a name with accents is written the way the network expects', () => {
    expect(readServerName('@ana@café.test')).toBe('xn--caf-dma.test');
  });

  test.each([
    '', 'ana', 'localhost', '127.0.0.1', 'https://[::1]/', '2130706433', '0x7f.1', 'social.test:8080',
    'https://user:word@social.test', 'ftp://social.test', 'a b.test', '@@social.test'
  ])('%j is refused', (typed) => expect(readServerName(typed)).toBeUndefined());

  test('a refused address calls nothing', async () => {
    expect(await start('127.0.0.1')).toEqual({ result: 'invalid', reason: 'not_found' });
    expect(hosts).toEqual([]);
  });
});

describe('connecting', () => {
  test('asks only for reading, with a proof that the same Fedivan comes back', async () => {
    const url = new URL(await signInAddress());
    expect(url.origin + url.pathname).toBe('https://social.test/oauth/authorize');
    expect(url.searchParams.get('scope')).toBe('read:statuses profile');
    expect(url.searchParams.get('redirect_uri')).toBe(returnTo);
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('state')!.length).toBeGreaterThan(40);
    const registration = fake.calls.find((call) => call.path === '/api/v1/apps')!;
    expect(registration.body.get('scopes')).toBe('read:statuses profile');
  });

  test.each([
    ['does not list it', ['read', 'read:accounts', 'read:statuses']],
    ['publishes nothing', null]
  ])('asks for read:accounts when the server %s', async (_, scopes) => {
    fake.scopes = scopes;
    expect(new URL(await signInAddress()).searchParams.get('scope')).toBe('read:statuses read:accounts');
  });

  test('stores the account, and keeps it after a restart', async () => {
    expect(await connect()).toEqual({ result: 'connected' });
    const { accounts, pending } = JSON.parse(await stored());
    expect(accounts.mastodon).toMatchObject({
      server: 'social.test', acct: 'reader', accountId: '1', scope: 'read:statuses profile', state: 'connected'
    });
    expect(pending).toEqual([]);
    fake.posts = manyPosts(1, T0, 1000);
    mastodon = createMastodon(await Store.open(dir));
    expect((await read()).entries).toHaveLength(1);
  });

  test('a refused sign-in connects nothing and cannot be used again', async () => {
    const url = await signInAddress();
    const back = new URL(fake.decide(url, 'deny')).searchParams;
    expect(await mastodon.finishConnection(back)).toEqual({ result: 'refused' });
    expect(await mastodon.finishConnection(back)).toEqual({ result: 'expired' });
    expect(store.accounts()).toEqual({});
  });

  test('a return that Fedivan did not start, or a second one, is refused', async () => {
    const back = new URL(fake.decide(await signInAddress(), 'allow')).searchParams;
    const forged = new URLSearchParams({ code: back.get('code')!, state: 'guess' });
    expect(await mastodon.finishConnection(forged)).toEqual({ result: 'expired' });
    expect(await mastodon.finishConnection(new URLSearchParams())).toEqual({ result: 'expired' });
    expect(await mastodon.finishConnection(back)).toEqual({ result: 'connected' });
    expect(await mastodon.finishConnection(back)).toEqual({ result: 'expired' });
  });

  test('a sign-in older than one hour is refused', async () => {
    const back = new URL(fake.decide(await signInAddress(), 'allow')).searchParams;
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 61 * 60_000 });
    try {
      expect(await mastodon.finishConnection(back)).toEqual({ result: 'expired' });
    } finally {
      vi.useRealTimers();
    }
  });

  test('a server that does not exist, or is not Mastodon, is told apart from one that is down', async () => {
    expect(await start('nowhere.test')).toEqual({ result: 'invalid', reason: 'not_found' });
    fake.behaviour = 'nonsense';
    expect(await start()).toEqual({ result: 'invalid', reason: 'not_supported' });
    fake.behaviour = 'broken';
    expect(await failure(start())).toEqual({ kind: 'unreachable' });
    // Nothing was written at all.
    await expect(stored()).rejects.toThrow('ENOENT');
  });

  test('access given but not usable is ended at once', async () => {
    fake.reader = { error: 'nothing useful' };
    await failure(connect());
    expect(fake.tokens.size).toBe(0);
    expect(store.accounts()).toEqual({});
  });

  test('another account replaces the first, whose access is ended', async () => {
    await connect();
    await connect(other, 'other.test');
    expect(store.accounts().mastodon?.server).toBe('other.test');
    await vi.waitFor(() => expect(fake.tokens.size).toBe(0));
    expect(other.tokens.size).toBe(1);
  });
});

describe('reading', () => {
  beforeEach(async () => void (await connect()));

  test('pages follow each other without a gap or a repeat, down to the end', async () => {
    fake.posts = manyPosts(95, T0, 60_000);
    const keys: string[] = [];
    let cursor: string | undefined;
    let pages = 0;
    do {
      const page = await read(cursor);
      keys.push(...page.entries.map((entry) => entry.key));
      cursor = page.cursor;
      pages++;
    } while (cursor && pages < 10);
    expect(keys).toEqual(fake.posts.map((post) => `mastodon:${post.id}`));
    expect(pages).toBe(4);
  });

  test('every edge case of the specification gives an entry', async () => {
    fake.posts = Object.values(edgeCases);
    const page = await read();
    expect(page.entries).toHaveLength(Object.keys(edgeCases).length);
    expect(page.skipped).toBe(0);
  });

  test('a timeline being prepared is marked as such', async () => {
    fake.behaviour = 'preparing';
    expect(await read()).toEqual({ entries: [], skipped: 0, incomplete: true });
  });

  test.each(['broken', 'nonsense', 'redirecting'] as const)('a server that is %s is unreachable', async (behaviour) => {
    fake.behaviour = behaviour;
    expect(await failure(read())).toEqual({ kind: 'unreachable' });
  });

  test('a silent server is given up when asked to', async () => {
    fake.behaviour = 'silent';
    const began = Date.now();
    expect(await failure(mastodon.fetchPage(undefined, AbortSignal.timeout(200)))).toEqual({ kind: 'unreachable' });
    expect(Date.now() - began).toBeLessThan(1500);
  });

  test('access details go to the reader’s server only, even when it redirects', async () => {
    fake.behaviour = 'redirecting';
    hosts = [];
    await failure(read());
    expect(hosts).toEqual(['social.test']);
  });

  test('only reading is ever asked of the server', async () => {
    await read();
    await mastodon.disconnect();
    const written = fake.calls.filter((call) => call.method !== 'GET').map((call) => call.path);
    expect(new Set(written)).toEqual(new Set(['/api/v1/apps', '/oauth/token', '/oauth/revoke']));
  });
});

describe('disconnecting', () => {
  test('erases everything and ends the access', async () => {
    await connect();
    await signInAddress(); // started, never finished
    await mastodon.disconnect();
    expect(fake.tokens.size).toBe(0);
    for (const secret of fake.secrets) expect(await stored()).not.toContain(secret);
    await expect(read()).rejects.toBeInstanceOf(NotConnectedError);
  });

  test('erases everything even when the server cannot be told, and says so', async () => {
    await connect();
    fake.behaviour = 'broken';
    expect(await failure(mastodon.disconnect())).toEqual({ kind: 'unreachable' });
    for (const secret of fake.secrets) expect(await stored()).not.toContain(secret);
  });

  test('without an account, does nothing', async () => {
    await mastodon.disconnect();
    expect(hosts).toEqual([]);
  });
});
