import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { request, type IncomingHttpHeaders } from 'node:http';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((done) => probe.listen(0, '127.0.0.1', done));
  const { port } = probe.address() as AddressInfo;
  await new Promise((done) => probe.close(done));
  return port;
}

export interface Answer {
  status: number;
  headers: IncomingHttpHeaders;
  body: string;
}

/** The normal build, started as the reader starts it, with calls to networks sent to the fakes. */
export class Fedivan {
  dataDir = '';
  port = 0;
  /** Everything it printed, over all its starts. */
  logs = '';
  #process: ChildProcess | undefined;
  #env: Record<string, string>;

  constructor(routes: Record<string, string> = {}, env: Record<string, string> = {}) {
    this.#env = { FEDIVAN_TEST_ROUTES: JSON.stringify(routes), ...env };
  }

  get origin() {
    return `http://127.0.0.1:${this.port}`;
  }

  /** Resolves once it listens. Rejects with what it printed if it stops instead. */
  async start(): Promise<this> {
    this.dataDir ||= await mkdtemp(join(tmpdir(), 'fedivan-data-'));
    this.port ||= await freePort();
    const child = spawn(
      process.execPath,
      ['--import', `file://${resolve('tests/fakes/route-fetch.js')}`, 'server/index.js'],
      {
        env: {
          PATH: process.env.PATH,
          FEDIVAN_PORT: String(this.port),
          FEDIVAN_DATA_DIR: this.dataDir,
          ...this.#env
        }
      }
    );
    this.#process = child;
    await new Promise<void>((done, fail) => {
      const read = (chunk: Buffer) => {
        this.logs += chunk.toString();
        if (this.logs.includes('is listening on')) done();
      };
      child.stdout.on('data', read);
      child.stderr.on('data', read);
      child.once('exit', () => fail(new Error(this.logs)));
    });
    return this;
  }

  async stop() {
    const child = this.#process;
    if (!child || child.exitCode !== null) return;
    const ended = new Promise((done) => child.once('exit', done));
    child.kill();
    await ended;
    this.logs = this.logs.replaceAll('is listening on', 'was listening on');
  }

  async remove() {
    await this.stop();
    if (this.dataDir) await rm(this.dataDir, { recursive: true, force: true });
  }

  /** A plain request. `fetch` would not let a test choose the Host header. */
  request(path: string, options: { headers?: Record<string, string>; form?: Record<string, string>; host?: string } = {}) {
    const body = options.form ? new URLSearchParams(options.form).toString() : undefined;
    return new Promise<Answer>((done, fail) => {
      const req = request(
        {
          host: options.host ?? '127.0.0.1',
          port: this.port,
          path,
          method: body === undefined ? 'GET' : 'POST',
          headers: {
            // As a browser does. Without it, SvelteKit answers forms with data instead of a page.
            Accept: 'text/html,*/*',
            ...(body === undefined ? {} : { 'Content-Type': 'application/x-www-form-urlencoded', Origin: this.origin }),
            ...options.headers
          }
        },
        (res) => {
          let text = '';
          res.on('data', (chunk) => (text += chunk));
          res.on('end', () => done({ status: res.statusCode ?? 0, headers: res.headers, body: text }));
        }
      );
      req.on('error', fail);
      req.end(body);
    });
  }
}
