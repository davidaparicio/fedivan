// Times in the reader's own time zone and language (FR-010). Only used in the browser.

export function fullTime(at: string): string {
  return new Date(at).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' });
}

/** The time alone for today, and the date as well before that. */
export function shortTime(at: string, now = new Date()): string {
  const date = new Date(at);
  const time = { hour: '2-digit', minute: '2-digit' } as const;
  if (date.toDateString() === now.toDateString()) return date.toLocaleTimeString(undefined, time);
  const year = date.getFullYear() === now.getFullYear() ? undefined : 'numeric';
  return date.toLocaleString(undefined, { day: 'numeric', month: 'short', year, ...time });
}
