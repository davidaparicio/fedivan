import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Store, type MastodonAccount } from '../../src/lib/server/store.ts';

let root: string;
let dir: string;
const file = () => join(dir, 'fedivan.json');

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'fedivan-store-'));
  dir = join(root, 'data');
});
afterEach(async () => {
  vi.useRealTimers();
  await rm(root, { recursive: true });
});

const account: MastodonAccount = {
  server: 'social.test',
  acct: 'reader',
  accountId: '1',
  scope: 'read:statuses profile',
  state: 'connected',
  client: { id: 'id', secret: 'client-secret-value' },
  token: 'token-value'
};

test('a change is kept and read again', async () => {
  const store = await Store.open(dir);
  await store.change((content) => void (content.accounts.mastodon = account));
  expect((await Store.open(dir)).accounts().mastodon).toEqual(account);
});

test('the file is replaced whole: what was removed is gone, and nothing else is left', async () => {
  const store = await Store.open(dir);
  await store.change((content) => void (content.accounts.mastodon = account));
  await store.change((content) => void delete content.accounts.mastodon);
  expect(await readFile(file(), 'utf8')).not.toContain('token-value');
  expect(await readdir(dir)).toEqual(['fedivan.json']);
});

test.skipIf(process.platform === 'win32')('only the owner can read the directory and the file', async () => {
  const store = await Store.open(dir);
  await store.change(() => {});
  expect((await stat(dir)).mode & 0o777).toBe(0o700);
  expect((await stat(file())).mode & 0o777).toBe(0o600);
});

test('two changes at once are both kept', async () => {
  const store = await Store.open(dir);
  await Promise.all([
    store.change((content) => void (content.accounts.mastodon = account)),
    store.addPending('mastodon', 'a'),
    store.addPending('mastodon', 'b')
  ]);
  const stored = JSON.parse(await readFile(file(), 'utf8'));
  expect(stored.accounts.mastodon.token).toBe('token-value');
  expect(stored.pending.map((p: { data: string }) => p.data)).toEqual(['a', 'b']);
});

test('a change that fails leaves everything as it was and does not block the next', async () => {
  const store = await Store.open(dir);
  await expect(
    store.change((content) => {
      content.accounts.mastodon = account;
      throw new Error('no');
    })
  ).rejects.toThrow('no');
  expect(store.accounts()).toEqual({});
  await store.change((content) => void (content.accounts.mastodon = account));
  expect(store.accounts().mastodon).toEqual(account);
});

test('a pending connection is used once, by its own network, even by two requests at once', async () => {
  const store = await Store.open(dir);
  const key = await store.addPending('mastodon', { verifier: 'pending-secret' });
  expect(await store.takePending('bluesky', key)).toBeUndefined();
  const taken = await Promise.all([store.takePending('mastodon', key), store.takePending('mastodon', key)]);
  expect(taken).toEqual([{ verifier: 'pending-secret' }, undefined]);
  expect(await readFile(file(), 'utf8')).not.toContain('pending-secret');
});

test('a pending connection leaves the file after one hour, without any other change', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  const store = await Store.open(dir);
  const key = await store.addPending('mastodon', 'pending-secret');
  await vi.advanceTimersByTimeAsync(59 * 60 * 1000);
  expect(await readFile(file(), 'utf8')).toContain('pending-secret');
  await vi.advanceTimersByTimeAsync(2 * 60 * 1000);
  expect(await store.takePending('mastodon', key)).toBeUndefined();
  await store.change(() => {});
  expect(await readFile(file(), 'utf8')).not.toContain('pending-secret');
});

test('an old pending connection is removed at the start', async () => {
  const old = { key: 'k', network: 'mastodon', createdAt: '2026-01-01T00:00:00Z', data: 'pending-secret' };
  await Store.open(dir);
  await writeFile(file(), JSON.stringify({ version: 1, accounts: {}, pending: [old] }));
  await Store.open(dir);
  expect(await readFile(file(), 'utf8')).not.toContain('pending-secret');
});

test.each(['', '{"version":1', '{"version":2,"accounts":{},"pending":[]}', '[]', '{"version":1}'])(
  'an unreadable file stops the start and is left untouched: %j',
  async (text) => {
    await Store.open(dir);
    await writeFile(file(), text);
    await expect(Store.open(dir)).rejects.toThrow(/cannot be read, and was left as it is/);
    expect(await readFile(file(), 'utf8')).toBe(text);
  }
);
