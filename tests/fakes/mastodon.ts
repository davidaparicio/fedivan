import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';

type Json = Record<string, unknown>;

/** How the fake answers the calls Fedivan makes. The sign-in page itself always works. */
export type Behaviour =
  | 'normal'
  | 'silent' // accepts the connection and never answers
  | 'broken' // 503
  | 'nonsense' // 200 with a web page
  | 'refusing' // 401
  | 'limiting' // 429
  | 'preparing' // 206
  | 'redirecting'; // to another site

/** A Mastodon server with one person, `reader`, and a home timeline the test fills. */
export class FakeMastodon {
  /** Home timeline, newest first. */
  posts: Json[] = [];
  behaviour: Behaviour = 'normal';
  /** Milliseconds before each answer. */
  delay = 0;
  /** What the published settings list, or null for a server too old to publish them. */
  scopes: string[] | null = ['read', 'read:accounts', 'read:statuses', 'profile'];
  reader: Json = { id: '1', username: 'reader', acct: 'reader', display_name: 'Reader' };
  /** Every call received from Fedivan. */
  calls: { method: string; path: string; query: URLSearchParams; authorization?: string; body: URLSearchParams }[] = [];
  /** Every secret ever given out, so that tests can search for them. */
  secrets: string[] = [];
  /** Tokens still accepted. */
  tokens = new Set<string>();

  #apps = new Map<string, { secret: string; redirect: string; scopes: string }>();
  #codes = new Map<string, { clientId: string; challenge: string | null; scope: string; redirect: string }>();
  #server = createServer((req, res) => void this.#answer(req, res));

  async start(): Promise<this> {
    await new Promise<void>((done) => this.#server.listen(0, '127.0.0.1', done));
    return this;
  }

  get origin() {
    return `http://127.0.0.1:${(this.#server.address() as AddressInfo).port}`;
  }

  async stop() {
    this.#server.closeAllConnections();
    await new Promise((done) => this.#server.close(done));
  }

  #secret(name: string) {
    const value = `${name}-${randomBytes(16).toString('hex')}`;
    this.secrets.push(value);
    return value;
  }

  /** What the reader's browser gets after pressing "Allow" or "Deny" on `authorizeUrl`. */
  decide(authorizeUrl: string, decision: 'allow' | 'deny'): string {
    const query = new URL(authorizeUrl).searchParams;
    const app = this.#apps.get(query.get('client_id') ?? '');
    const redirect = query.get('redirect_uri') ?? '';
    const scope = query.get('scope') ?? '';
    if (!app || app.redirect !== redirect) throw new Error('The fake refuses this sign-in address');
    if (!scope.split(' ').every((s) => app.scopes.split(' ').includes(s))) throw new Error('Unregistered scope');

    const back = new URL(redirect);
    back.searchParams.set('state', query.get('state') ?? '');
    if (decision === 'deny') {
      back.searchParams.set('error', 'access_denied');
    } else {
      const code = this.#secret('code');
      this.#codes.set(code, {
        clientId: query.get('client_id')!,
        challenge: query.get('code_challenge'),
        scope,
        redirect
      });
      back.searchParams.set('code', code);
    }
    return back.href;
  }

  async #answer(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? '/', 'https://fake.test');
    let text = '';
    for await (const chunk of req) text += chunk;
    const json = (code: number, body: unknown, headers: Record<string, string> = {}) =>
      res.writeHead(code, { 'Content-Type': 'application/json', ...headers }).end(JSON.stringify(body));

    if (url.pathname === '/oauth/authorize') {
      const link = (decision: 'allow' | 'deny', label: string) =>
        `<a href="${this.decide(url.href, decision).replaceAll('&', '&amp;')}">${label}</a>`;
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<h1>Fake Mastodon</h1><p>${url.searchParams.get('scope')}</p>${link('allow', 'Allow')} ${link('deny', 'Deny')}`);
      return;
    }

    const body = new URLSearchParams(text);
    const authorization = req.headers.authorization;
    this.calls.push({ method: req.method ?? '', path: url.pathname, query: url.searchParams, authorization, body });
    if (this.delay) await new Promise((done) => setTimeout(done, this.delay));

    switch (this.behaviour) {
      case 'silent':
        return;
      case 'broken':
        return json(503, { error: 'Down' });
      case 'nonsense':
        return res.writeHead(200, { 'Content-Type': 'text/html' }).end('<h1>Parked domain</h1>');
      case 'refusing':
        return json(401, { error: 'The access token was revoked' });
      case 'limiting':
        return json(429, { error: 'Too many requests' }, { 'X-RateLimit-Reset': '2027-01-01T00:05:00.000Z' });
      case 'redirecting':
        return res.writeHead(302, { Location: 'https://thief.test/' }).end();
    }

    const route = `${req.method} ${url.pathname}`;
    if (route === 'GET /.well-known/oauth-authorization-server') {
      return this.scopes ? json(200, { scopes_supported: this.scopes }) : json(404, { error: 'Not found' });
    }
    if (route === 'POST /api/v1/apps') {
      const scopes = body.get('scopes') ?? '';
      const known = this.scopes ?? ['read', 'read:accounts', 'read:statuses'];
      if (!scopes.split(' ').every((s) => known.includes(s))) return json(422, { error: 'Invalid scopes' });
      const id = this.#secret('client');
      const secret = this.#secret('client-secret');
      this.#apps.set(id, { secret, redirect: body.get('redirect_uris') ?? '', scopes });
      return json(200, { id: '1', name: body.get('client_name'), client_id: id, client_secret: secret });
    }
    const app = this.#apps.get(body.get('client_id') ?? '');
    const isApp = app !== undefined && app.secret === body.get('client_secret');
    if (route === 'POST /oauth/token') {
      const code = this.#codes.get(body.get('code') ?? '');
      this.#codes.delete(body.get('code') ?? '');
      const challenge = createHash('sha256').update(body.get('code_verifier') ?? '').digest('base64url');
      if (!isApp || !code || code.clientId !== body.get('client_id') || code.redirect !== body.get('redirect_uri')) {
        return json(400, { error: 'invalid_grant' });
      }
      if (code.challenge && code.challenge !== challenge) return json(400, { error: 'invalid_grant' });
      const token = this.#secret('token');
      this.tokens.add(token);
      return json(200, { access_token: token, token_type: 'Bearer', scope: code.scope, created_at: 1 });
    }
    if (route === 'POST /oauth/revoke') {
      if (!isApp) return json(403, { error: 'unauthorized_client' });
      this.tokens.delete(body.get('token') ?? '');
      return json(200, {});
    }

    if (!this.tokens.has(authorization?.replace('Bearer ', '') ?? '')) return json(401, { error: 'No access' });
    if (route === 'GET /api/v1/accounts/verify_credentials') return json(200, this.reader);
    if (route === 'GET /api/v1/timelines/home') {
      if (this.behaviour === 'preparing') return json(206, []);
      const limit = Math.min(Number(url.searchParams.get('limit') ?? 20), 40);
      const before = url.searchParams.get('max_id');
      // Compared as numbers, as Mastodon does: the cursor need not be a post that still exists.
      const older = before ? this.posts.filter((p) => BigInt(p.id as string) < BigInt(before)) : this.posts;
      const page = older.slice(0, limit);
      const last = page.at(-1);
      const next = `<https://social.test/api/v1/timelines/home?limit=${limit}&max_id=${last?.id}>; rel="next"`;
      const previous = `<https://social.test/api/v1/timelines/home?min_id=${page[0]?.id}>; rel="prev"`;
      return json(200, page, last ? { Link: `${next}, ${previous}` } : {});
    }
    return json(404, { error: 'Not found' });
  }
}
