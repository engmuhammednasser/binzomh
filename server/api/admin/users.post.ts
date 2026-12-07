import { audit } from '../../cms/enquiry-settings'
import { emailValue, requireOwner, usernameValue, userByEmail } from '../../cms/admins'
import { adminUsersView } from '../../cms/admin-users'
import { invalid, limitedJson, stringValue } from '../../cms/http'
import { hashPassword } from '../../cms/password'

const MAX_USERS = 20

/**
 * Owners add dashboard accounts, set usernames and remove accounts. POST
 * only (the WAF allows it everywhere). Removing an account signs it out
 * everywhere; an owner cannot remove themself, so an owner always remains.
 */
export default defineEventHandler(async (event) => {
  const { db, session } = requireOwner(event, true)
  const body = await limitedJson(event, 4096)
  const taken = (username: string, except = '') => {
    if (db.prepare('SELECT 1 FROM users WHERE username = ? COLLATE NOCASE AND email <> ?').get(username, except)) {
      throw createError({ statusCode: 409, statusMessage: 'Username taken' })
    }
  }
  if (body.action === 'add') {
    const email = emailValue(body.email)
    const username = usernameValue(body.username)
    const password = stringValue(body.password, 'password', 1024)
    if (password.length < 12) invalid('Password too short')
    const role = body.role === 'owner' || body.role === 'editor' ? body.role : invalid('Invalid role')
    if (userByEmail(db, email)) throw createError({ statusCode: 409, statusMessage: 'Email taken' })
    taken(username)
    const { n } = db.prepare('SELECT count(*) AS n FROM users').get() as { n: number }
    if (n >= MAX_USERS) invalid('Account limit reached')
    db.prepare('INSERT INTO users(email, password, username, role, created) VALUES(?,?,?,?,?)').run(email, await hashPassword(password), username, role, Date.now())
    audit(db, session.email, 'user.add', { email, username, role })
  }
  else if (body.action === 'username') {
    const email = emailValue(body.email)
    const username = usernameValue(body.username)
    if (!userByEmail(db, email)) throw createError({ statusCode: 404, statusMessage: 'Account not found' })
    taken(username, email)
    db.prepare('UPDATE users SET username = ? WHERE email = ?').run(username, email)
    audit(db, session.email, 'user.username', { email, username })
  }
  else if (body.action === 'unlock') {
    const email = emailValue(body.email)
    if (!userByEmail(db, email)) throw createError({ statusCode: 404, statusMessage: 'Account not found' })
    // Setting the lock's end to now also stops older failures from counting.
    db.prepare('UPDATE users SET locked_until = ? WHERE email = ?').run(Date.now(), email)
    db.prepare('DELETE FROM account_locks WHERE email = ?').run(email)
    audit(db, session.email, 'user.unlock', { email })
  }
  else if (body.action === 'remove') {
    const email = emailValue(body.email)
    if (email === session.email) invalid('Cannot remove yourself')
    if (!userByEmail(db, email)) throw createError({ statusCode: 404, statusMessage: 'Account not found' })
    db.exec('BEGIN IMMEDIATE')
    try {
      db.prepare('DELETE FROM sessions WHERE email = ?').run(email)
      db.prepare('DELETE FROM users WHERE email = ?').run(email)
      db.exec('COMMIT')
    }
    catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
    audit(db, session.email, 'user.remove', { email })
  }
  else {
    invalid('Unknown action')
  }
  return adminUsersView(db)
})
