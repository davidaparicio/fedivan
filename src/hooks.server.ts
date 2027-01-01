import type { Handle, HandleServerError, ServerInit } from '@sveltejs/kit/hooks';
import { log, whereFrom } from '#lib/server/log.ts';
import { openStore } from '#lib/server/store.ts';

// An unreadable file stops the start here, before anything is served.
export const init: ServerInit = async () => {
  await openStore();
};

export const handle: Handle = async ({ event, resolve }) => {
  const response = await resolve(event);
  // Everything that passes here is about the reader's accounts or timeline. Built files do not.
  response.headers.set('Cache-Control', 'no-store');
  return response;
};

export const handleError: HandleServerError = ({ kind, error, event }) => {
  if (kind === 'unknown') {
    log('error', 'unexpected_error', { route: event.route.id ?? 'none', kind: whereFrom(error) });
  }
};
