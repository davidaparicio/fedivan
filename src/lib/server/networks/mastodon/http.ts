import { NetworkError } from '../types.ts';

export interface MastodonAnswer {
  status: number;
  headers: Headers;
  /** Undefined when the answer is not JSON. */
  body: unknown;
}

/**
 * One call to the reader's server, over HTTPS only. Redirects are never followed, so access details cannot
 * be led elsewhere. Throws only when no answer came; the error says nothing about the call.
 */
export async function call(
  server: string,
  path: string,
  options: { signal: AbortSignal; token?: string; form?: Record<string, string> }
): Promise<MastodonAnswer> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  try {
    const response = await fetch(`https://${server}${path}`, {
      method: options.form ? 'POST' : 'GET',
      body: options.form && new URLSearchParams(options.form),
      headers,
      redirect: 'manual',
      signal: options.signal
    });
    const text = await response.text();
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      body = undefined;
    }
    return { status: response.status, headers: response.headers, body };
  } catch (error) {
    if (isUnknownName(error)) throw new UnknownServerError({ kind: 'unreachable' });
    throw new NetworkError({ kind: 'unreachable' });
  }
}

/** The name does not exist. While connecting, this is a typing mistake more often than a failure. */
export class UnknownServerError extends NetworkError {}

const isUnknownName = (error: unknown) =>
  (error as { cause?: { code?: unknown } } | null)?.cause?.code === 'ENOTFOUND';

/** The named text fields of an answer, or nothing if one is missing. */
export function fields<Name extends string>(body: unknown, ...names: Name[]): Record<Name, string> | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const found = {} as Record<Name, string>;
  for (const name of names) {
    const value = (body as Record<string, unknown>)[name];
    if (typeof value !== 'string' || !value) return undefined;
    found[name] = value;
  }
  return found;
}
