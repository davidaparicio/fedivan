// Starts Fedivan around the server SvelteKit builds. Why it is needed: specs/001-merged-timeline/research.md, R8.
import { createServer } from 'node:http';
import { isIP } from 'node:net';
import { readConfig } from './config.js';

const PROTOCOL_HEADER = 'x-fedivan-protocol';

/** @param {unknown} error */
function stop(error) {
  const reason = error instanceof Error ? error.message : String(error);
  console.error(`Fedivan could not start. ${reason}`);
  process.exit(1);
}

/**
 * Fedivan has no login, and any website can point its own name at 127.0.0.1. Only names that cannot be
 * someone else's are accepted.
 * @param {string | undefined} header
 * @param {string[]} hostnames
 */
function isAllowedHost(header, hostnames) {
  if (!header || !/^[A-Za-z0-9._:[\]-]+$/.test(header)) return false;
  let name;
  try {
    name = new URL(`http://${header}`).hostname;
  } catch {
    return false;
  }
  return name === 'localhost' || isIP(name.replace(/^\[|\]$/g, '')) !== 0 || hostnames.includes(name);
}

/** @returns {Promise<(req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse, next: () => void) => Promise<void>>} */
async function loadHandler() {
  // Read by the built server when it loads. The header is set below on every request, never trusted from outside.
  process.env.FEDIVAN_INTERNAL_PROTOCOL_HEADER = PROTOCOL_HEADER;
  const built = new URL('../build/handler.js', import.meta.url).href;
  try {
    return (await import(built)).handler;
  } catch (error) {
    if (/** @type {{ code?: string }} */ (error)?.code === 'ERR_MODULE_NOT_FOUND') {
      throw new Error('It is not built yet, or not completely: run "npm ci" and "npm run build" first.');
    }
    throw error;
  }
}

async function start() {
  const config = readConfig(process.env);
  const handler = await loadHandler();

  const server = createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');

    if (!isAllowedHost(req.headers.host, config.hostnames)) {
      res.writeHead(421, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Fedivan does not answer to this name. Add it to FEDIVAN_HOSTNAMES if it is yours.\n');
      return;
    }

    req.headers[PROTOCOL_HEADER] = config.https ? 'https' : 'http';
    void handler(req, res, () => {
      res.writeHead(404).end();
    });
  });

  server.on('error', (error) => {
    const code = /** @type {NodeJS.ErrnoException} */ (error).code;
    if (code === 'EADDRINUSE') stop(new Error(`Port ${config.port} is already used. Choose another with FEDIVAN_PORT.`));
    else stop(error);
  });
  server.listen(config.port, config.host, () => {
    const shown = config.host.includes(':') ? `[${config.host}]` : config.host;
    console.log(`Fedivan is listening on http://${shown}:${config.port}`);
  });

  for (const signal of /** @type {const} */ (['SIGINT', 'SIGTERM'])) {
    process.once(signal, () => {
      server.close(() => process.exit(0));
      server.closeIdleConnections();
      setTimeout(() => process.exit(0), 3000).unref();
    });
  }
}

start().catch(stop);
