import { randomBytes } from 'node:crypto';
import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { Network } from '../timeline/types.ts';
import { getConfig } from './config.ts';

// The only file Fedivan writes. Shapes and rules are in specs/001-merged-timeline/data-model.md, "Stored on disk".

export type AccountState = 'connected' | 'needs_reconnect';

export interface BlueskyAccount {
  did: string;
  handle: string;
  scope: string;
  broadAccess: boolean;
  state: AccountState;
  /** SECRET, owned by the Bluesky library. */
  session: unknown | null;
}

export interface MastodonAccount {
  /** Host name, such as mastodon.social. */
  server: string;
  acct: string;
  accountId: string;
  scope: string;
  state: AccountState;
  /** SECRET */
  client: { id: string; secret: string } | null;
  /** SECRET */
  token: string | null;
}

export interface PendingConnection {
  /** Random value checked on return. */
  key: string;
  network: Network;
  createdAt: string;
  /** SECRET */
  data: unknown;
}

export interface StoredFile {
  version: 1;
  accounts: { bluesky?: BlueskyAccount; mastodon?: MastodonAccount };
  pending: PendingConnection[];
}

const FILE_NAME = 'fedivan.json';
const PENDING_LIFETIME = 60 * 60 * 1000;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function parse(text: string): StoredFile | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isObject(value) || value.version !== 1 || !isObject(value.accounts)) return undefined;
  if (!Object.values(value.accounts).every(isObject)) return undefined;
  const { pending } = value;
  if (!Array.isArray(pending)) return undefined;
  if (!pending.every((p) => isObject(p) && typeof p.key === 'string' && typeof p.createdAt === 'string')) {
    return undefined;
  }
  return value as unknown as StoredFile;
}

const isExpired = (pending: PendingConnection, now: number) =>
  // Written so that a date that cannot be read counts as expired.
  !(now - Date.parse(pending.createdAt) < PENDING_LIFETIME);

export class Store {
  readonly #dir: string;
  #content: StoredFile;
  /** Changes run one after the other. */
  #queue: Promise<unknown> = Promise.resolve();
  #cleaning: NodeJS.Timeout | undefined;

  private constructor(dir: string, content: StoredFile) {
    this.#dir = dir;
    this.#content = content;
  }

  static async open(dir: string): Promise<Store> {
    const path = join(dir, FILE_NAME);
    await mkdir(dir, { recursive: true, mode: 0o700 });

    let text: string | undefined;
    try {
      text = await readFile(path, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw new Error(`The file ${path} cannot be opened (${(error as NodeJS.ErrnoException).code}).`);
      }
    }
    const content: StoredFile | undefined =
      text === undefined ? { version: 1, accounts: {}, pending: [] } : parse(text);
    if (!content) {
      throw new Error(
        `The file ${path} cannot be read, and was left as it is. Repair it, or move it away to start again without any account.`
      );
    }

    const store = new Store(dir, content);
    // Left behind if Fedivan was stopped in the middle of a change. It may hold secrets.
    await rm(store.#temporaryPath, { force: true });
    if (content.pending.some((p) => isExpired(p, Date.now()))) await store.change(() => {});
    else store.#planCleaning();
    return store;
  }

  get #temporaryPath() {
    return join(this.#dir, `${FILE_NAME}.tmp`);
  }

  /** A copy of the accounts. */
  accounts(): StoredFile['accounts'] {
    return structuredClone(this.#content.accounts);
  }

  /** Applies one change and writes the whole file. Nothing changes if writing fails. */
  change<T>(apply: (content: StoredFile) => T): Promise<T> {
    const run = this.#queue.then(async () => {
      const next = structuredClone(this.#content);
      const result = apply(next);
      next.pending = next.pending.filter((p) => !isExpired(p, Date.now()));
      await this.#write(next);
      this.#content = next;
      this.#planCleaning();
      return result;
    });
    this.#queue = run.catch(() => {});
    return run;
  }

  /** Remembers a sign-in in progress and returns its random key. */
  async addPending(network: Network, data: unknown): Promise<string> {
    const key = randomBytes(32).toString('base64url');
    await this.change((content) => {
      content.pending.push({ key, network, createdAt: new Date().toISOString(), data });
    });
    return key;
  }

  /** Returns what was remembered, once. */
  async takePending(network: Network, key: string): Promise<unknown | undefined> {
    const matches = (p: PendingConnection) => p.key === key && p.network === network;
    if (!this.#content.pending.some(matches)) return undefined;
    return this.change((content) => {
      const found = content.pending.find(matches);
      content.pending = content.pending.filter((p) => p !== found);
      return found && !isExpired(found, Date.now()) ? found.data : undefined;
    });
  }

  async #write(content: StoredFile) {
    const temporary = this.#temporaryPath;
    try {
      const file = await open(temporary, 'w', 0o600);
      try {
        await file.writeFile(JSON.stringify(content, null, 2) + '\n');
        await file.sync();
      } finally {
        await file.close();
      }
      await rename(temporary, join(this.#dir, FILE_NAME));
    } catch (error) {
      await rm(temporary, { force: true }).catch(() => {});
      throw error;
    }
  }

  /** Abandoned sign-ins leave the file after an hour, even if nothing else happens. */
  #planCleaning() {
    clearTimeout(this.#cleaning);
    if (this.#content.pending.length === 0) return;
    const oldest = Math.min(...this.#content.pending.map((p) => Date.parse(p.createdAt)));
    const delay = Math.max(oldest + PENDING_LIFETIME - Date.now(), 1000);
    this.#cleaning = setTimeout(() => void this.change(() => {}).catch(() => {}), delay);
    this.#cleaning.unref();
  }
}

let opened: Promise<Store> | undefined;

/** The store of this process. */
export function openStore(): Promise<Store> {
  return (opened ??= Store.open(getConfig().dataDir));
}
