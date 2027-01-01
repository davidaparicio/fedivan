import { isIP } from 'node:net';

/**
 * The host name in what the reader typed: `mastodon.social`, `@name@mastodon.social`, or a pasted address.
 * Nothing if there is none. Only names are accepted, because Fedivan then calls this address.
 */
export function readServerName(typed: string): string | undefined {
  let value = typed.trim();
  if (!/^https?:\/\//i.test(value)) {
    const account = /^@?[^@\s/]+@([^@\s/]+)$/.exec(value);
    if (account) value = account[1]!;
    value = `https://${value}`;
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }
  if (url.username || url.password || url.port) return undefined;
  const name = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!name.includes('.') || name.startsWith('[') || isIP(name)) return undefined;
  return name;
}
