import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

export function openDatabase(path: string) {
  const fullPath = resolve(path)
  mkdirSync(dirname(fullPath), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(fullPath)
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA busy_timeout=5000;
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS users (email TEXT PRIMARY KEY, password TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, email TEXT NOT NULL REFERENCES users(email), csrf TEXT NOT NULL, expires INTEGER NOT NULL, touched INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS attempts (key TEXT PRIMARY KEY, count INTEGER NOT NULL, until INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS workspace (id INTEGER PRIMARY KEY CHECK(id=1), draft TEXT NOT NULL, published TEXT NOT NULL, revision INTEGER NOT NULL, published_revision INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS revisions (id INTEGER PRIMARY KEY, draft TEXT NOT NULL, action TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS enquiries (id TEXT PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS media (name TEXT PRIMARY KEY, data BLOB NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL);
    -- First outbox (one row per enquiry, single env-configured recipient).
    -- Superseded by notification_deliveries; kept so a rollback to the
    -- release that wrote it still works and its rows are preserved.
    CREATE TABLE IF NOT EXISTS enquiry_notifications (id TEXT PRIMARY KEY REFERENCES enquiries(id) ON DELETE CASCADE, state TEXT NOT NULL CHECK(state IN ('pending','sent','failed','skipped')), attempts INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, updated INTEGER NOT NULL);
    -- Enquiry settings managed in the dashboard (single row). Both switches
    -- start off; nothing is public or emailed until an editor turns it on.
    CREATE TABLE IF NOT EXISTS enquiry_settings (id INTEGER PRIMARY KEY CHECK(id=1), form_enabled INTEGER NOT NULL DEFAULT 0 CHECK(form_enabled IN (0,1)), notify_enabled INTEGER NOT NULL DEFAULT 0 CHECK(notify_enabled IN (0,1)), max_recipients INTEGER NOT NULL DEFAULT 10, updated INTEGER NOT NULL DEFAULT 0);
    INSERT OR IGNORE INTO enquiry_settings(id) VALUES(1);
    CREATE TABLE IF NOT EXISTS notification_recipients (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)), created INTEGER NOT NULL, updated INTEGER NOT NULL);
    -- One row per message per recipient. "recipient" is the address captured
    -- when the enquiry arrived (snapshot); later settings changes never
    -- redirect it. "accepted" means the local mail transport accepted the
    -- message, not that it reached an inbox.
    CREATE TABLE IF NOT EXISTS notification_deliveries (id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('enquiry','test')), enquiry_id TEXT REFERENCES enquiries(id) ON DELETE CASCADE, recipient_id TEXT, recipient TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('pending','accepted','retrying','failed')), attempts INTEGER NOT NULL DEFAULT 0, round_attempts INTEGER NOT NULL DEFAULT 0, manual_retries INTEGER NOT NULL DEFAULT 0, next_attempt INTEGER NOT NULL, last_attempt INTEGER, accepted_at INTEGER, error TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL);
    CREATE UNIQUE INDEX IF NOT EXISTS notification_deliveries_once ON notification_deliveries(enquiry_id, recipient COLLATE NOCASE) WHERE kind='enquiry';
    CREATE INDEX IF NOT EXISTS notification_deliveries_due ON notification_deliveries(state, next_attempt);
    CREATE INDEX IF NOT EXISTS notification_deliveries_enquiry ON notification_deliveries(enquiry_id);
    -- Who changed which enquiry setting, when. No secrets, no customer data.
    CREATE TABLE IF NOT EXISTS settings_audit (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL);
    -- Every dashboard sign-in attempt: when, from which address and browser,
    -- which account (when the name matched one), and whether it succeeded.
    -- Never a password, and never what was typed for an unknown account.
    CREATE TABLE IF NOT EXISTS logins (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, ok INTEGER NOT NULL CHECK(ok IN (0,1)), email TEXT, ip TEXT NOT NULL, agent TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS logins_at ON logins(at);
    -- An account locked for one client address after repeated wrong
    -- passwords from it; other addresses (the real admin) are unaffected.
    CREATE TABLE IF NOT EXISTS account_locks (email TEXT NOT NULL, ip TEXT NOT NULL, until INTEGER NOT NULL, PRIMARY KEY(email, ip));
  `)
  // Accounts created before usernames and roles existed are owners.
  const columns = new Set((db.prepare('PRAGMA table_info(users)').all() as { name: string }[]).map(column => column.name))
  if (!columns.has('username')) db.exec('ALTER TABLE users ADD COLUMN username TEXT COLLATE NOCASE')
  if (!columns.has('role')) db.exec(`ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'owner' CHECK(role IN ('owner','editor'))`)
  if (!columns.has('created')) db.exec('ALTER TABLE users ADD COLUMN created INTEGER NOT NULL DEFAULT 0')
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_username ON users(username COLLATE NOCASE)')
  // When an owner last unlocked the account (ms): failures before it no
  // longer count towards a lock. (Locks themselves live in account_locks.)
  if (!columns.has('locked_until')) db.exec('ALTER TABLE users ADD COLUMN locked_until INTEGER NOT NULL DEFAULT 0')
  // Why a sign-in failed: 'password', 'ip-limit' (too many tries from one
  // address) or 'locked' (the account is locked). Empty for successes.
  const loginColumns = new Set((db.prepare('PRAGMA table_info(logins)').all() as { name: string }[]).map(column => column.name))
  if (!loginColumns.has('reason')) db.exec(`ALTER TABLE logins ADD COLUMN reason TEXT NOT NULL DEFAULT ''`)
  return db
}
