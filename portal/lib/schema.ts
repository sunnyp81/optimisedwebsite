import type { D1Database } from './types';

// Created on first use in each isolate. IF NOT EXISTS keeps it safe to repeat.
const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS property (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, initials TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS import_run (
    id INTEGER PRIMARY KEY AUTOINCREMENT, property_id TEXT NOT NULL, kind TEXT NOT NULL,
    external_id TEXT NOT NULL, generated_at TEXT NOT NULL, received_at TEXT NOT NULL,
    sha256 TEXT NOT NULL, payload TEXT NOT NULL, UNIQUE (property_id, kind, external_id))`,
  `CREATE INDEX IF NOT EXISTS import_run_lookup ON import_run (property_id, kind, generated_at)`,
  `CREATE TABLE IF NOT EXISTS observation (
    run_id INTEGER NOT NULL, property_id TEXT NOT NULL, metric TEXT NOT NULL, as_of TEXT NOT NULL,
    source TEXT NOT NULL, win TEXT NOT NULL, status TEXT NOT NULL, value REAL NOT NULL,
    PRIMARY KEY (run_id, metric))`,
  `CREATE INDEX IF NOT EXISTS observation_series ON observation (property_id, metric, as_of)`,
  `CREATE TABLE IF NOT EXISTS decision_event (
    id INTEGER PRIMARY KEY AUTOINCREMENT, property_id TEXT NOT NULL, decision_key TEXT NOT NULL,
    action TEXT NOT NULL, at TEXT NOT NULL, session_ref TEXT NOT NULL, rev TEXT)`,
  `CREATE INDEX IF NOT EXISTS decision_lookup ON decision_event (property_id, decision_key, id)`,
  `CREATE TABLE IF NOT EXISTS session (
    token_hash TEXT PRIMARY KEY, pw_fp TEXT NOT NULL, created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL, last_seen INTEGER NOT NULL, revoked_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS trusted_device (
    token_hash TEXT PRIMARY KEY, pw_fp TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL)`,
  // who: 'i:' + hashed IP, or 'd:' + hashed known-device cookie
  `CREATE TABLE IF NOT EXISTS login_attempt (
    id INTEGER PRIMARY KEY AUTOINCREMENT, who TEXT NOT NULL, at INTEGER NOT NULL, ok INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS login_attempt_who ON login_attempt (who, at)`,
  `CREATE INDEX IF NOT EXISTS login_attempt_at ON login_attempt (at)`,
];

let ready: Promise<void> | null = null;

export function ensureSchema(db: D1Database): Promise<void> {
  if (!ready) {
    ready = db
      .batch(STATEMENTS.map((s) => db.prepare(s)))
      .then(() => undefined)
      .catch((e) => {
        ready = null;
        throw e;
      });
  }
  return ready;
}
