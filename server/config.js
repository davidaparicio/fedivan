// The five settings of Fedivan. Plain JavaScript because the start file reads them before anything is built.
import { resolve } from 'node:path';

/**
 * @typedef {object} Config
 * @property {number} port
 * @property {string} host address to listen on
 * @property {string} dataDir
 * @property {string[]} hostnames extra names allowed in the address bar
 * @property {boolean} https true behind an HTTPS proxy
 */

/**
 * @param {Record<string, string | undefined>} env
 * @returns {Config}
 */
export function readConfig(env) {
  const portText = env.FEDIVAN_PORT?.trim() || '4455';
  const port = /^\d{1,5}$/.test(portText) ? Number(portText) : NaN;
  if (!(port >= 1 && port <= 65535)) {
    throw new Error(`FEDIVAN_PORT must be a number from 1 to 65535, not "${portText}".`);
  }

  const host = env.FEDIVAN_HOST?.trim() || '127.0.0.1';
  if (!/^[A-Za-z0-9.:_-]+$/.test(host)) {
    throw new Error(`FEDIVAN_HOST must be an address such as 127.0.0.1 or 0.0.0.0, not "${host}".`);
  }

  const hostnames = (env.FEDIVAN_HOSTNAMES ?? '')
    .split(',')
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean);
  for (const name of hostnames) {
    if (!/^[a-z0-9_]([a-z0-9._-]*[a-z0-9_])?$/.test(name)) {
      throw new Error(
        `FEDIVAN_HOSTNAMES must be names separated by commas, such as "nas.local", without "http://" or a port. "${name}" is not one.`
      );
    }
  }

  const httpsText = env.FEDIVAN_HTTPS?.trim().toLowerCase() || 'false';
  if (httpsText !== 'true' && httpsText !== 'false') {
    throw new Error(`FEDIVAN_HTTPS must be true or false, not "${httpsText}".`);
  }

  return {
    port,
    host,
    hostnames,
    https: httpsText === 'true',
    dataDir: resolve(env.FEDIVAN_DATA_DIR?.trim() || './data')
  };
}
