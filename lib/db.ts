import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { siteMode, dataDir } from './settings';

type SqliteModule = typeof import('node:sqlite');

function sqlite(): SqliteModule {
  // Resolved at run time so the bundler does not try to resolve the node:sqlite module.
  const sqliteModule = process.getBuiltinModule?.('node:sqlite') as SqliteModule | undefined;
  if (!sqliteModule) throw new Error('This application requires node:sqlite (Node.js 22.13 or later, 24 LTS recommended).');
  return sqliteModule;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS participants (
  id TEXT PRIMARY KEY,
  recovery_hash TEXT NOT NULL UNIQUE,
  created TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  created TEXT NOT NULL,
  last_seen TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_participant ON sessions(participant_id);

CREATE TABLE IF NOT EXISTS consents (
  participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('signature', 'reaction', 'suggestion', 'comment')),
  text_version TEXT NOT NULL,
  notice_version TEXT NOT NULL,
  granted TEXT NOT NULL,
  PRIMARY KEY (participant_id, purpose, text_version)
);

CREATE TABLE IF NOT EXISTS signatures (
  id TEXT PRIMARY KEY,
  participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  version_id TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  notice_version TEXT NOT NULL,
  created TEXT NOT NULL,
  UNIQUE (participant_id, version_id)
);
CREATE INDEX IF NOT EXISTS signatures_version ON signatures(version_id);

CREATE TABLE IF NOT EXISTS reactions (
  participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  target TEXT NOT NULL,
  notice_version TEXT NOT NULL,
  created TEXT NOT NULL,
  PRIMARY KEY (participant_id, target)
);
CREATE INDEX IF NOT EXISTS reactions_target ON reactions(target);

CREATE TABLE IF NOT EXISTS suggestions (
  id TEXT PRIMARY KEY,
  participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('new-principle', 'improve-principle', 'feedback')),
  principle_id TEXT,
  version_id TEXT NOT NULL,
  title TEXT,
  text TEXT NOT NULL,
  rationale TEXT,
  status TEXT NOT NULL DEFAULT 'under-review' CHECK (status IN ('under-review', 'in-consideration', 'accepted', 'not-included')),
  editor_note TEXT,
  implemented_in TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  content_hash TEXT NOT NULL,
  notice_version TEXT NOT NULL,
  created TEXT NOT NULL,
  updated TEXT NOT NULL,
  UNIQUE (participant_id, content_hash)
);
CREATE INDEX IF NOT EXISTS suggestions_participant ON suggestions(participant_id);

-- Public comments on a principle. Shown without any author identity; only the author's own browser sees which are theirs.
CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  target TEXT NOT NULL,
  text TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  notice_version TEXT NOT NULL,
  created TEXT NOT NULL,
  locale TEXT NOT NULL DEFAULT 'tr',
  hidden_at TEXT,
  hidden_reason TEXT,
  hidden_note TEXT,
  UNIQUE (participant_id, target, content_hash)
);
CREATE INDEX IF NOT EXISTS comments_target ON comments(target, created);
CREATE INDEX IF NOT EXISTS comments_participant ON comments(participant_id);

-- Reports about a comment. Nothing about the reporter is stored. There is at most one undecided row per
-- comment and reason; a decided row stays as the record of the decision until its own retention ends,
-- also when the comment itself is gone (so there is no foreign key).
CREATE TABLE IF NOT EXISTS comment_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  comment_id TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('personal-data', 'harassment', 'illegal', 'spam', 'other')),
  count INTEGER NOT NULL DEFAULT 1,
  notes TEXT NOT NULL DEFAULT '[]',
  created TEXT NOT NULL,
  updated TEXT NOT NULL,
  decision TEXT CHECK (decision IN ('kept', 'hidden', 'deleted')),
  decided TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS comment_reports_open ON comment_reports(comment_id, reason) WHERE decision IS NULL;
-- However a comment is deleted (author, editor, purge, erasure of all records), its undecided reports go with it.
CREATE TRIGGER IF NOT EXISTS comment_reports_cleanup AFTER DELETE ON comments
BEGIN
  DELETE FROM comment_reports WHERE comment_id = OLD.id AND decision IS NULL;
END;

-- Issues on GitHub that belong to a deleted suggestion and must go too. "blanked" is set when only the text could be removed.
CREATE TABLE IF NOT EXISTS github_removals (
  ref TEXT PRIMARY KEY,
  issue INTEGER,
  node TEXT,
  created TEXT NOT NULL,
  blanked TEXT
);

-- Security events without identifiers: kind and time only.
CREATE TABLE IF NOT EXISTS security_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  time TEXT NOT NULL
);
`;

const TOMBSTONE_SCHEMA = `
-- Hashes of deleted record ids. They keep deleted records from coming back when a backup is restored.
CREATE TABLE IF NOT EXISTS tombstones (
  id_hash TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  time TEXT NOT NULL
);
`;

type Pool = Map<string, DatabaseSync>;
const globalStore = globalThis as unknown as { __slmDatabases?: Pool };

/** Columns added after the first release: existing databases are upgraded on first open. */
const ADDED_COLUMNS: [string, string, string][] = [
  ['signatures', 'locale', "TEXT NOT NULL DEFAULT 'tr'"],
  ['consents', 'locale', "TEXT NOT NULL DEFAULT 'tr'"],
  ['suggestions', 'locale', "TEXT NOT NULL DEFAULT 'tr'"],
  // github_ref is only set when the suggestion was given for publication (lib/github.ts).
  ['suggestions', 'github_ref', 'TEXT'],
  ['suggestions', 'github_tried', 'TEXT'],
  ['suggestions', 'github_issue', 'INTEGER'],
  ['suggestions', 'github_node', 'TEXT'],
  ['suggestions', 'github_url', 'TEXT'],
  ['comments', 'hidden_at', 'TEXT'],
  ['comments', 'hidden_reason', 'TEXT'],
  ['comments', 'hidden_note', 'TEXT'],
];

function ensureColumns(database: DatabaseSync): void {
  for (const [table, column, definition] of ADDED_COLUMNS) {
    const existing = database.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    if (!existing.some((m) => m.name === column)) database.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

/** However a suggestion is deleted (author, editor, purge, erasure of all records, restore), its issue is queued for removal. Needs the added columns. */
const AFTER_COLUMNS = `
CREATE TRIGGER IF NOT EXISTS suggestions_github_cleanup AFTER DELETE ON suggestions
WHEN OLD.github_ref IS NOT NULL AND OLD.github_tried IS NOT NULL
BEGIN
  INSERT OR IGNORE INTO github_removals (ref, issue, node, created)
  VALUES (OLD.github_ref, OLD.github_issue, OLD.github_node, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
END;
`;

/** Databases created before comments existed have a CHECK on consents.purpose that rejects "comment"; the table is rebuilt once. */
function migrateConsentPurposes(database: DatabaseSync): void {
  const row = database.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'consents'").get() as { sql: string } | undefined;
  if (!row || row.sql.includes("'comment'")) return;
  database.exec(`
      ALTER TABLE consents RENAME TO consents_old;
      CREATE TABLE consents (
        participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
        purpose TEXT NOT NULL CHECK (purpose IN ('signature', 'reaction', 'suggestion', 'comment')),
        text_version TEXT NOT NULL,
        notice_version TEXT NOT NULL,
        granted TEXT NOT NULL,
        locale TEXT NOT NULL DEFAULT 'tr',
        PRIMARY KEY (participant_id, purpose, text_version)
      );
      INSERT INTO consents (participant_id, purpose, text_version, notice_version, granted, locale)
        SELECT participant_id, purpose, text_version, notice_version, granted, locale FROM consents_old;
      DROP TABLE consents_old;
    `);
}

/** Schema and upgrades run in one write transaction: the server and the editor tool may open the file at the same moment. */
function prepareSchema(database: DatabaseSync, schema: string, migrate: boolean): void {
  database.exec('BEGIN IMMEDIATE');
  try {
    database.exec(schema);
    if (migrate) {
      ensureColumns(database);
      database.exec(AFTER_COLUMNS);
      migrateConsentPurposes(database);
    }
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}

function openDatabase(file: string, schema: string, migrate = false): DatabaseSync {
  const pool = (globalStore.__slmDatabases ??= new Map());
  // The schema is part of the key, so a development server that reloads this module upgrades the file it already has open.
  const key = `${file}\n${schema}`;
  const existing = pool.get(key);
  if (existing) return existing;
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const { DatabaseSync: DatabaseCtor } = sqlite();
  const db = new DatabaseCtor(file);
  try {
    // busy_timeout comes first: switching to WAL needs a lock that another process may hold for a moment.
    db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON;');
    prepareSchema(db, schema, migrate);
  } catch (error) {
    db.close();
    throw error;
  }
  pool.set(key, db);
  return db;
}

/** Preview and live records live in separate files, so trial records never mix with the live database. */
export function databaseFile(): string {
  return path.join(dataDir(), siteMode() === 'live' ? 'manifesto.sqlite' : 'preview-trial.sqlite');
}

export function tombstoneFile(): string {
  return path.join(dataDir(), siteMode() === 'live' ? 'tombstones.sqlite' : 'preview-tombstones.sqlite');
}

export function db(): DatabaseSync {
  return openDatabase(databaseFile(), SCHEMA, true);
}

export function tombstoneLog(): DatabaseSync {
  return openDatabase(tombstoneFile(), TOMBSTONE_SCHEMA);
}

/** Runs the callback in a single transaction; on error nothing is persisted. */
export function transaction<T>(body: () => T): T {
  const database = db();
  database.exec('BEGIN IMMEDIATE');
  try {
    const result = body();
    database.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      database.exec('ROLLBACK');
    } catch {
      /* the transaction may already be closed */
    }
    throw error;
  }
}

/** Writes the WAL back and empties it, so deleted text does not linger there. Harmless while the server is busy. */
export function checkpoint(): void {
  for (const database of [db(), tombstoneLog()]) database.exec('PRAGMA wal_checkpoint(TRUNCATE)');
}

const BACKUP_NAME = /^manifesto-(\d{4}-\d{2}-\d{2})T(\d{2})(\d{2})(\d{2})Z\.sqlite(\..+)?$/;

/**
 * Writes a consistent copy of the database while the site keeps running, and deletes copies (also encrypted
 * ones, "….sqlite.age") older than the given number of days. The tombstone log is left out on purpose: it
 * must never be restored from a backup.
 */
export function backupDatabase(directory: string, retentionDays: number): { file: string; removed: string[] } {
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().slice(0, 19).replace(/:/g, '');
  const file = path.join(directory, `manifesto-${stamp}Z.sqlite`);
  db().prepare('VACUUM INTO ?').run(file);
  fs.chmodSync(file, 0o600);
  const limit = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  const removed = fs.readdirSync(directory).filter((name) => {
    const m = BACKUP_NAME.exec(name);
    return m && Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}Z`) < limit;
  });
  for (const name of removed) fs.rmSync(path.join(directory, name));
  return { file, removed };
}

export function closeDatabases(): void {
  for (const database of globalStore.__slmDatabases?.values() ?? []) {
    try {
      database.close();
    } catch {
      /* ignore */
    }
  }
  globalStore.__slmDatabases?.clear();
}
