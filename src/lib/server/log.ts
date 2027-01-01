type Level = 'info' | 'warn' | 'error';

/**
 * Writes one line: what happened, where, and the kind of problem. Callers pass fixed words, route patterns
 * and error kinds only, never an address, a header, a body, or anything received from a network.
 */
export function log(level: Level, event: string, details: Record<string, string | number> = {}) {
  const rest = Object.entries(details).map(([name, value]) => `${name}=${value}`);
  console[level]([new Date().toISOString(), level, event, ...rest].join(' '));
}

/** Where an unexpected error comes from, without its message, which may quote private data. */
export function whereFrom(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown';
  const frame = error.stack?.split('\n').find((line) => /^\s+at /.test(line));
  return `${error.name}${frame ? `@${frame.trim().slice(3).replace(/\s+/g, '_')}` : ''}`;
}
