import { writeFile, readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { readConfig } from '../../src/lib/server/config.ts';
import { Fedivan } from '../fakes/fedivan.ts';

const homeAddress = Object.values(networkInterfaces())
  .flat()
  .find((i) => i && i.family === 'IPv4' && !i.internal)?.address;

describe('settings', () => {
  test('by default only this machine can reach Fedivan', () => {
    const config = readConfig({});
    expect(config).toMatchObject({ host: '127.0.0.1', port: 4455, hostnames: [], https: false });
    expect(config.dataDir).toMatch(/data$/);
  });

  test.each([
    [{ FEDIVAN_PORT: 'abc' }, /FEDIVAN_PORT/],
    [{ FEDIVAN_PORT: '70000' }, /FEDIVAN_PORT/],
    [{ FEDIVAN_HOST: 'http://x' }, /FEDIVAN_HOST /],
    [{ FEDIVAN_HOSTNAMES: 'http://nas.local' }, /FEDIVAN_HOSTNAMES/],
    [{ FEDIVAN_HTTPS: 'yes' }, /FEDIVAN_HTTPS/]
  ])('a wrong value is named: %j', (env, message) => {
    expect(() => readConfig(env)).toThrow(message);
  });
});

describe('the built server', () => {
  const fedivan = new Fedivan({}, { FEDIVAN_HOST: '0.0.0.0', FEDIVAN_HOSTNAMES: 'nas.local, Other.local' });
  beforeAll(() => fedivan.start());
  afterAll(() => fedivan.remove());

  test.each(['localhost', '127.0.0.1', '[::1]', '192.168.1.20', 'nas.local', 'other.local', 'NAS.local'])(
    'answers to %s',
    async (name) => {
      expect((await fedivan.request('/', { headers: { Host: `${name}:${fedivan.port}` } })).status).toBe(200);
    }
  );

  test.each(['evil.test', 'localhost.evil.test', '127.0.0.1.evil.test', 'evil.test#127.0.0.1', 'evil.test@127.0.0.1'])(
    'refuses the foreign name %j',
    async (name) => {
      for (const path of ['/', '/favicon.ico', '/api/timeline/mastodon']) {
        expect((await fedivan.request(path, { headers: { Host: name } })).status).toBe(421);
      }
    }
  );

  // Refused disconnections come back as a page, accepted ones too; only 403 means "another site".
  const form = { network: 'mastodon' };

  test('accepts its own forms over plain HTTP', async () => {
    expect((await fedivan.request('/accounts?/disconnect', { form })).status).not.toBe(403);
  });

  test.skipIf(!homeAddress)('accepts its own forms from a home network address', async () => {
    const origin = `http://${homeAddress}:${fedivan.port}`;
    const answer = await fedivan.request('/accounts?/disconnect', { host: homeAddress, form, headers: { Origin: origin } });
    expect(answer.status).not.toBe(403);
  });

  test.each(['https://evil.test', 'null', 'http://127.0.0.1:1'])('refuses a form from %s', async (origin) => {
    const answer = await fedivan.request('/accounts?/disconnect', { form, headers: { Origin: origin } });
    expect(answer.status).toBe(403);
  });

  test('the protocol cannot be chosen from outside', async () => {
    const answer = await fedivan.request('/accounts?/disconnect', {
      form,
      headers: { Origin: `https://127.0.0.1:${fedivan.port}`, 'X-Fedivan-Protocol': 'https' }
    });
    expect(answer.status).toBe(403);
  });

  test('sends the security headers', async () => {
    const { headers } = await fedivan.request('/');
    const policy = String(headers['content-security-policy']);
    expect(policy).toMatch(/script-src 'self' 'nonce-[^']+'/);
    expect(policy).not.toMatch(/script-src[^;]*unsafe/);
    // Chrome applies this to the redirect from the form to a network's sign-in page.
    expect(policy).toContain("form-action 'self' https:");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['referrer-policy']).toBe('same-origin');
    expect(headers['access-control-allow-origin']).toBeUndefined();
    expect(headers['cache-control']).toBe('no-store');
  });
});

test('stray settings of other programs have no effect', async () => {
  const fedivan = new Fedivan({}, { ORIGIN: 'https://evil.test', PORT: '1', HOST_HEADER: 'x-forwarded-host' });
  await fedivan.start();
  const answer = await fedivan.request('/accounts?/disconnect', {
    form: { network: 'mastodon' },
    headers: { Origin: 'https://evil.test' }
  });
  expect(answer.status).toBe(403);
  await fedivan.remove();
});

test('an unreadable file stops the start with a clear message and is left untouched', async () => {
  const fedivan = new Fedivan();
  await fedivan.start();
  await fedivan.stop();
  const path = join(fedivan.dataDir, 'fedivan.json');
  await writeFile(path, '{"version":1,"accounts":{"mastodon":{"token":"half-written');
  await expect(fedivan.start()).rejects.toThrow(/could not start\. The file .*fedivan\.json cannot be read/);
  expect(fedivan.logs).not.toContain('half-written');
  expect(await readFile(path, 'utf8')).toContain('half-written');
  await fedivan.remove();
});
