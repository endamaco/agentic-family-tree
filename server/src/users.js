/* Who may come in. The administrator is whoever signs in with ADMIN_EMAIL. */
const STATUSES = new Set(['pending', 'approved', 'rejected', 'revoked']);
/** Something the administrator can put right: `word` names the sentence to show, in the language files. */
export class Problem extends Error { constructor(word) { super(word); this.word = word; } }

export const normalizeEmail = (email) => String(email ?? '').trim().toLowerCase();

const shape = (r) => r && {
  id: r.id, email: r.email, name: r.name, status: r.status, personId: r.person_id, chat: !!r.chat,
  limitMicro: r.limit_micro, createdAt: r.created_at, lastSeen: r.last_seen, hasSignedIn: r.google_sub !== null,
};

export class Users {
  constructor(db, { adminEmail, now = Date.now }) {
    this.db = db;
    this.adminEmail = normalizeEmail(adminEmail);
    this.now = now;
  }

  isAdmin(user) { return !!user && user.email === this.adminEmail; }
  get(id) { return shape(this.db.prepare('SELECT * FROM users WHERE id = ?').get(id)); }
  list() { return this.db.prepare('SELECT * FROM users ORDER BY name COLLATE NOCASE, email').all().map(shape); }

  waiting() { return this.db.prepare("SELECT count(*) n FROM users WHERE status = 'pending'").get().n; }

  seen(id) { this.db.prepare('UPDATE users SET last_seen = ? WHERE id = ?').run(this.now(), id); }

  /** Called once Google has vouched for the address. */
  signIn({ sub, email, name }) {
    const address = normalizeEmail(email);
    const label = String(name || address.split('@')[0]).replace(/\s+/g, ' ').trim().slice(0, 120);
    return this.db.transaction(() => {
      const t = this.now();
      let row = this.db.prepare('SELECT * FROM users WHERE google_sub = ?').get(sub);
      const sameAddress = this.db.prepare('SELECT * FROM users WHERE email = ?').get(address);
      let isNew = false;
      if (sameAddress && sameAddress.id !== row?.id) {
        // An address approved in advance is taken by the first Google account that proves it owns it.
        if (row || sameAddress.google_sub !== null) throw new Error('This address already belongs to another Google account');
        row = sameAddress;
      }
      if (!row) {
        const { lastInsertRowid } = this.db.prepare("INSERT INTO users (email, status, created_at) VALUES (?, 'pending', ?)").run(address, t);
        row = { id: lastInsertRowid };
        isNew = address !== this.adminEmail;
      }
      this.db.prepare('UPDATE users SET google_sub = ?, email = ?, name = ?, last_seen = ? WHERE id = ?').run(sub, address, label, t, row.id);
      if (address === this.adminEmail) this.db.prepare("UPDATE users SET status = 'approved', chat = 1 WHERE id = ?").run(row.id);
      return { user: this.get(row.id), isNew };
    })();
  }

  /** Returns whether anything changed. */
  setStatus(id, status) {
    if (!STATUSES.has(status)) throw new Error('Unknown status');
    return this.db.transaction(() => {
      const user = this.get(id);
      if (!user) throw new Error('Unknown person');
      if (this.isAdmin(user)) throw new Problem('adminFixed');
      if (status !== 'approved') this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
      if (user.status === status) return false;
      this.db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, id);
      return true;
    })();
  }

  preApprove(email) {
    const address = normalizeEmail(email);
    if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(address)) throw new Problem('notAnEmail');
    this.db.prepare(`INSERT INTO users (email, status, created_at) VALUES (?, 'approved', ?)
      ON CONFLICT(email) DO UPDATE SET status = 'approved'`).run(address, this.now());
    return shape(this.db.prepare('SELECT * FROM users WHERE email = ?').get(address));
  }

  update(id, changes) {
    const columns = { chat: 'chat', personId: 'person_id', limitMicro: 'limit_micro' };
    for (const [key, column] of Object.entries(columns)) {
      if (!(key in changes)) continue;
      const value = key === 'chat' ? Number(!!changes.chat) : changes[key];
      this.db.prepare(`UPDATE users SET ${column} = ? WHERE id = ?`).run(value, id);
    }
  }
}
