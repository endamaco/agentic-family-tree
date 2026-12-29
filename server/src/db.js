/* The database. Migrations only ever add, so that going back to the previous version keeps working. */
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const MIGRATIONS = [
  `CREATE TABLE users (
     id INTEGER PRIMARY KEY, google_sub TEXT UNIQUE, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL DEFAULT '',
     status TEXT NOT NULL CHECK (status IN ('pending','approved','rejected','revoked')),
     person_id TEXT, chat INTEGER NOT NULL DEFAULT 0, limit_micro INTEGER, created_at INTEGER NOT NULL, last_seen INTEGER);
   CREATE TABLE sessions (hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
   CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
   CREATE TABLE usage (
     id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), admin INTEGER NOT NULL, day TEXT NOT NULL, at INTEGER NOT NULL,
     model TEXT NOT NULL, reserved_micro INTEGER NOT NULL, cost_micro INTEGER, tokens_in INTEGER, tokens_out INTEGER);
   CREATE INDEX usage_day ON usage(day, user_id);`,
];

export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  for (let v = db.pragma('user_version', { simple: true }); v < MIGRATIONS.length; v++) {
    db.transaction(() => { db.exec(MIGRATIONS[v]); db.pragma(`user_version = ${v + 1}`); })();
  }
  return db;
}

/** The date where the server lives (the TZ setting), as YYYY-MM-DD. */
export const localDay = (ms) => new Intl.DateTimeFormat('sv-SE').format(ms);
