import { createHash, randomBytes } from 'node:crypto';
import type { MastodonAccount, Store } from '../../store.ts';
import { NetworkError, type FinishResult, type StartInput, type StartResult } from '../types.ts';
import { readServerName } from './address.ts';
import { call, fields, UnknownServerError } from './http.ts';

// Sign-in on the reader's own server (research R4). Fedivan never sees a password.

const STEP_LIMIT = 10_000;
const ENDING_LIMIT = 5_000;

interface Pending {
  server: string;
  client: { id: string; secret: string };
  verifier: string;
  returnTo: string;
  scope: string;
}

const unreachable = () => new NetworkError({ kind: 'unreachable' });

export async function startConnection(store: Store, input: StartInput): Promise<StartResult> {
  const server = readServerName(input.identifier);
  if (!server) return { result: 'invalid', reason: 'not_found' };

  try {
    const scope = `read:statuses ${await nameScope(server)}`;
    const answer = await call(server, '/api/v1/apps', {
      signal: AbortSignal.timeout(STEP_LIMIT),
      form: { client_name: 'Fedivan', redirect_uris: input.returnTo, scopes: scope }
    });
    if (answer.status === 429 || answer.status >= 500) throw unreachable();
    const app = answer.status === 200 && fields(answer.body, 'client_id', 'client_secret');
    // Something answers there, but not a Mastodon server.
    if (!app) return { result: 'invalid', reason: 'not_supported' };

    const verifier = randomBytes(48).toString('base64url');
    const pending: Pending = {
      server,
      client: { id: app.client_id, secret: app.client_secret },
      verifier,
      returnTo: input.returnTo,
      scope
    };
    const state = await store.addPending('mastodon', pending);
    const url = new URL(`https://${server}/oauth/authorize`);
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: app.client_id,
      redirect_uri: input.returnTo,
      scope,
      state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256'
    }).toString();
    return { result: 'redirect', url: url.href };
  } catch (error) {
    if (error instanceof UnknownServerError) return { result: 'invalid', reason: 'not_found' };
    throw error;
  }
}

/** `profile` gives the account's name and nothing else. Older servers only offer something broader. */
async function nameScope(server: string): Promise<'profile' | 'read:accounts'> {
  const { body } = await call(server, '/.well-known/oauth-authorization-server', {
    signal: AbortSignal.timeout(STEP_LIMIT)
  });
  const offered = (body as { scopes_supported?: unknown } | null | undefined)?.scopes_supported;
  return Array.isArray(offered) && offered.includes('profile') ? 'profile' : 'read:accounts';
}

export async function finishConnection(store: Store, params: URLSearchParams): Promise<FinishResult> {
  const pending = (await store.takePending('mastodon', params.get('state') ?? '')) as Pending | undefined;
  if (!pending) return { result: 'expired' };
  const code = params.get('code');
  if (!code) return { result: 'refused' };

  const { server, client } = pending;
  const answer = await call(server, '/oauth/token', {
    signal: AbortSignal.timeout(STEP_LIMIT),
    form: {
      grant_type: 'authorization_code',
      code,
      client_id: client.id,
      client_secret: client.secret,
      redirect_uri: pending.returnTo,
      code_verifier: pending.verifier
    }
  });
  // The code was already used, or is too old.
  if (answer.status === 400 || answer.status === 401) return { result: 'expired' };
  const token = answer.status === 200 ? fields(answer.body, 'access_token')?.access_token : undefined;
  if (!token) throw unreachable();

  let account: MastodonAccount;
  try {
    const who = await call(server, '/api/v1/accounts/verify_credentials', {
      signal: AbortSignal.timeout(STEP_LIMIT),
      token
    });
    const reader = who.status === 200 && fields(who.body, 'id', 'acct');
    if (!reader) throw unreachable();
    account = {
      server,
      acct: reader.acct,
      accountId: reader.id,
      scope: fields(answer.body, 'scope')?.scope ?? pending.scope,
      state: 'connected',
      client,
      token
    };
  } catch (error) {
    // Not kept, so it must not stay valid either.
    await endAccess(server, client, token).catch(() => {});
    throw error;
  }

  const replaced = await store.change((content) => {
    const previous = content.accounts.mastodon;
    content.accounts.mastodon = account;
    return previous;
  });
  // The reader is not kept waiting for this.
  if (replaced?.client && replaced.token) void endAccess(replaced.server, replaced.client, replaced.token).catch(() => {});
  return { result: 'connected' };
}

/** Erases first, so that the local data is gone whatever the server answers. */
export async function disconnect(store: Store): Promise<void> {
  const account = await store.change((content) => {
    const previous = content.accounts.mastodon;
    delete content.accounts.mastodon;
    // A sign-in started and not finished would bring the account back.
    content.pending = content.pending.filter((pending) => pending.network !== 'mastodon');
    return previous;
  });
  if (account?.client && account.token) await endAccess(account.server, account.client, account.token);
}

async function endAccess(server: string, client: { id: string; secret: string }, token: string) {
  const answer = await call(server, '/oauth/revoke', {
    signal: AbortSignal.timeout(ENDING_LIMIT),
    form: { client_id: client.id, client_secret: client.secret, token }
  });
  if (answer.status !== 200) throw unreachable();
}
