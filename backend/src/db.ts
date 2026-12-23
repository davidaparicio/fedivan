import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import type { Platform } from "fedivan-shared";
import { config } from "./config.js";

fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
const db = new Database(config.dbPath);
// The file holds account tokens. SQLite gives -wal and -shm the same mode.
fs.chmodSync(config.dbPath, 0o600);
db.pragma("journal_mode = WAL");

db.exec(`
  CREATE TABLE IF NOT EXISTS accounts (
    platform TEXT PRIMARY KEY,
    credentials_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS oauth_pending (
    state TEXT PRIMARY KEY,
    data_json TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
`);

const OAUTH_TTL_MS = 10 * 60_000;

const statements = {
  get: db.prepare<[Platform], { credentials_json: string }>(
    "SELECT credentials_json FROM accounts WHERE platform = ?",
  ),
  save: db.prepare(
    `INSERT INTO accounts (platform, credentials_json) VALUES (?, ?)
     ON CONFLICT (platform) DO UPDATE SET credentials_json = excluded.credentials_json`,
  ),
  replace: db.prepare(
    "UPDATE accounts SET credentials_json = ? WHERE platform = ? AND credentials_json = ?",
  ),
  remove: db.prepare("DELETE FROM accounts WHERE platform = ?"),
  addPending: db.prepare(
    "INSERT INTO oauth_pending (state, data_json, created_at) VALUES (?, ?, ?)",
  ),
  takePending: db.prepare<[string], { data_json: string }>(
    "DELETE FROM oauth_pending WHERE state = ? RETURNING data_json",
  ),
  expirePending: db.prepare("DELETE FROM oauth_pending WHERE created_at < ?"),
};

export function getCredentials<T>(platform: Platform): T | undefined {
  const row = statements.get.get(platform);
  return row && (JSON.parse(row.credentials_json) as T);
}

export function saveCredentials(platform: Platform, credentials: object) {
  statements.save.run(platform, JSON.stringify(credentials));
}

/**
 * Swaps credentials only if `previous` is still what is stored, so a token
 * refresh that finishes late cannot bring back a disconnected account.
 */
export function replaceCredentials(platform: Platform, previous: object, next: object) {
  statements.replace.run(JSON.stringify(next), platform, JSON.stringify(previous));
}

export function deleteCredentials(platform: Platform) {
  statements.remove.run(platform);
}

/** Remembers an OAuth attempt until its callback arrives. */
export function savePendingOAuth(state: string, data: object) {
  statements.expirePending.run(Date.now() - OAUTH_TTL_MS);
  statements.addPending.run(state, JSON.stringify(data), Date.now());
}

/** Returns the attempt for `state` and forgets it: each one works only once. */
export function takePendingOAuth<T>(state: string): T | undefined {
  statements.expirePending.run(Date.now() - OAUTH_TTL_MS);
  const row = statements.takePending.get(state);
  return row && (JSON.parse(row.data_json) as T);
}
