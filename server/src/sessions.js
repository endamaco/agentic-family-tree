/* Sessions. The database keeps only the fingerprint of each token, never the token. */
import { createHash, randomBytes } from 'node:crypto';

export const SESSION_SECONDS = 30 * 24 * 3600;
const fingerprint = (token) => createHash('sha256').update(String(token)).digest('hex');

export class Sessions {
  constructor(db, { now = Date.now } = {}) { this.db = db; this.now = now; }

  create(userId) {
    const token = randomBytes(32).toString('base64url');
    this.db.prepare('DELETE FROM sessions WHERE expires <= ?').run(this.now());
    this.db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(fingerprint(token), userId, this.now() + SESSION_SECONDS * 1000);
    return token;
  }
  find(token) {
    if (!token) return null;
    return this.db.prepare('SELECT user_id FROM sessions WHERE hash = ? AND expires > ?').get(fingerprint(token), this.now())?.user_id ?? null;
  }
  remove(token) { if (token) this.db.prepare('DELETE FROM sessions WHERE hash = ?').run(fingerprint(token)); }
  removeAll(userId) { this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId); }
}
