/* What each question costs, and when to stop. Every call to Claude is booked at its highest possible price before it starts. */
import { localDay } from './db.js';

/* Thousandths of a dollar per million tokens, which is billionths of a dollar per token. */
export const PRICES = {
  'claude-haiku-5-5': { name: 'Haiku 5.5', input: 100, output: 500, read: 10, write: 125, longAbove: 100_000, longTimes: 5 },
  'claude-sonnet-5-6': { name: 'Sonnet 5.6', input: 2000, output: 10_000, read: 100, write: 2500 },
};
const DAY = 86_400_000;
const CLOCK_SLACK_DAYS = 7;

export class LimitReached extends Error {
  constructor(scope) { super(`Daily limit reached: ${scope}`); this.scope = scope; }
}

function priceOf(model) {
  if (!Object.hasOwn(PRICES, model)) throw new Error(`No price known for ${model}`);
  return PRICES[model];
}

/** Millionths of a dollar, rounded up. */
export function cost(model, usage) {
  const p = priceOf(model);
  const fresh = usage.input_tokens || 0, read = usage.cache_read_input_tokens || 0, write = usage.cache_creation_input_tokens || 0;
  const times = p.longAbove && fresh + read + write > p.longAbove ? p.longTimes : 1;
  return Math.ceil((times * (fresh * p.input + read * p.read + write * p.write + (usage.output_tokens || 0) * p.output)) / 1000);
}

const SPENT = 'coalesce(sum(coalesce(cost_micro, reserved_micro)), 0)';

export class Budget {
  constructor(db, { settings, now = Date.now }) { Object.assign(this, { db, settings, now }); }

  /** A small computer without a clock battery can wake up in the past: a slightly older clock stays on the last day used. */
  day() {
    const today = localDay(this.now());
    const last = this.db.prepare('SELECT max(day) d FROM usage').get().d;
    return last && last > today && (Date.parse(last) - Date.parse(today)) / DAY <= CLOCK_SLACK_DAYS ? last : today;
  }

  reserve(user, model, { tokensIn, maxOut }) {
    const worst = cost(model, { cache_creation_input_tokens: tokensIn, output_tokens: maxOut });
    return this.db.transaction(() => {
      const day = this.day();
      if (!user.admin) {
        const { userLimit, totalLimit } = this.settings.all();
        const own = this.db.prepare(`SELECT ${SPENT} s FROM usage WHERE day = ? AND user_id = ?`).get(day, user.id).s;
        if (own + worst > (user.limitMicro ?? userLimit)) throw new LimitReached('user');
        const all = this.db.prepare(`SELECT ${SPENT} s FROM usage WHERE day = ? AND admin = 0`).get(day).s;
        if (all + worst > totalLimit) throw new LimitReached('total');
      }
      return this.db.prepare('INSERT INTO usage (user_id, admin, day, at, model, reserved_micro) VALUES (?, ?, ?, ?, ?, ?)')
        .run(user.id, Number(!!user.admin), day, this.now(), model, worst).lastInsertRowid;
    }).immediate();
  }

  settle(id, usage) {
    const { model } = this.db.prepare('SELECT model FROM usage WHERE id = ?').get(id);
    const tokensIn = (usage.input_tokens || 0) + (usage.cache_read_input_tokens || 0) + (usage.cache_creation_input_tokens || 0);
    this.db.prepare('UPDATE usage SET cost_micro = ?, tokens_in = ?, tokens_out = ? WHERE id = ?').run(cost(model, usage), tokensIn, usage.output_tokens || 0, id);
  }

  /** Only for a call that Claude certainly did not bill. */
  release(id) { this.db.prepare('DELETE FROM usage WHERE id = ? AND cost_micro IS NULL').run(id); }

  today() {
    const rows = this.db.prepare(`SELECT user_id, admin, ${SPENT} s FROM usage WHERE day = ? GROUP BY user_id, admin`).all(this.day());
    const sum = (admin) => rows.filter((r) => r.admin === admin).reduce((n, r) => n + r.s, 0);
    const perUser = new Map();
    rows.forEach((r) => perUser.set(r.user_id, (perUser.get(r.user_id) || 0) + r.s));
    return { perUser, total: sum(0), admin: sum(1) };
  }

  last30() {
    const from = localDay(Date.parse(this.day()) - 29 * DAY);
    const of = (admin) => this.db.prepare(`SELECT ${SPENT} s FROM usage WHERE day >= ? AND admin = ?`).get(from, admin).s;
    return { total: of(0), admin: of(1) };
  }
}
