import type { Entry } from './types.ts';

/** What decides the place of an entry. */
export type Position = Pick<Entry, 'sortTime' | 'network' | 'key'>;

/** Newest first. Equal times are settled by network, then by identifier, so the order never changes. */
export function compare(a: Position, b: Position): number {
  return (
    Date.parse(b.sortTime) - Date.parse(a.sortTime) ||
    compareText(a.network, b.network) ||
    compareText(a.key, b.key)
  );
}

// Not localeCompare, which depends on the reader's language.
const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export const isAbove = (a: Position, b: Position) => compare(a, b) < 0;

export const positionOf = ({ sortTime, network, key }: Position): Position => ({ sortTime, network, key });
