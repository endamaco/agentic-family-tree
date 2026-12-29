/* What the administrator can change from the panel. Money is in millionths of a dollar. */
import { PRICES } from './budget.js';

const DEFAULTS = { chatOn: true, model: 'claude-haiku-5-5', userLimit: 500_000, totalLimit: 2_000_000 };
const amount = (v) => Number.isSafeInteger(v) && v >= 0;
const VALID = { chatOn: (v) => typeof v === 'boolean', model: (v) => Object.hasOwn(PRICES, v), userLimit: amount, totalLimit: amount };

export class Settings {
  constructor(db) { this.db = db; }
  all() {
    const saved = Object.fromEntries(this.db.prepare('SELECT key, value FROM settings').all().map((r) => [r.key, JSON.parse(r.value)]));
    return Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, VALID[k](saved[k]) ? saved[k] : DEFAULTS[k]]));
  }
  set(changes) {
    for (const [k, v] of Object.entries(changes)) if (!VALID[k]?.(v)) throw new Error(`Not a valid value: ${k}`);
    const save = this.db.prepare('INSERT INTO settings VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
    this.db.transaction(() => Object.entries(changes).forEach(([k, v]) => save.run(k, JSON.stringify(v))))();
  }
}
