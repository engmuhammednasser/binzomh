import type { DatabaseSync } from 'node:sqlite'
import { tokenHash } from './password'

/**
 * Fixed-window counter in the existing `attempts` table. Keys are hashed, so
 * no client address is stored in clear. Returns false once `limit` hits have
 * been counted in the current window (the hit that would exceed it is not
 * counted, so a blocked client cannot extend its own window).
 */
export function allowHit(db: DatabaseSync, key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const hashed = tokenHash(key)
  // Expired windows are dropped here too, so the table stays small even when
  // nobody signs in (sign-in prunes it as well).
  db.prepare('DELETE FROM attempts WHERE until<=?').run(now)
  const row = db.prepare('SELECT count, until FROM attempts WHERE key=?').get(hashed) as { count: number, until: number } | undefined
  if (!row || row.until <= now) {
    db.prepare('INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=1, until=excluded.until').run(hashed, now + windowMs)
    return true
  }
  if (row.count >= limit) return false
  db.prepare('UPDATE attempts SET count=count+1 WHERE key=?').run(hashed)
  return true
}

/** True when `key` was seen within the window; otherwise records it. */
export function seenRecently(db: DatabaseSync, key: string, windowMs: number, now = Date.now()): boolean {
  const hashed = tokenHash(key)
  const row = db.prepare('SELECT until FROM attempts WHERE key=?').get(hashed) as { until: number } | undefined
  if (row && row.until > now) return true
  db.prepare('INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=1, until=excluded.until').run(hashed, now + windowMs)
  return false
}
