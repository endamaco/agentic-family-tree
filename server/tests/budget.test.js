import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../src/db.js';
import { Settings } from '../src/settings.js';
import { Budget, LimitReached, cost } from '../src/budget.js';

const HAIKU = 'claude-haiku-5-5';
const SONNET = 'claude-sonnet-5-6';
// Booked with Haiku: 40,000 in at $0.125 a million + 4,000 out at $0.50 a million = 7,000 millionths.
const ASK = { tokensIn: 40_000, maxOut: 4_000 };

function setup({ user = 500_000, total = 2_000_000, file = ':memory:', t = Date.UTC(2027, 0, 10, 12) } = {}) {
  const clock = { t };
  const db = openDb(file);
  for (const [id, email] of [[1, 'a@x.example'], [2, 'b@x.example'], [3, 'keeper@x.example']])
    db.prepare("INSERT OR IGNORE INTO users (id, email, status, created_at) VALUES (?, ?, 'approved', 0)").run(id, email);
  const settings = new Settings(db);
  settings.set({ userLimit: user, totalLimit: total });
  const budget = new Budget(db, { settings, now: () => clock.t });
  const anna = { id: 1, limitMicro: null }, ben = { id: 2, limitMicro: null }, keeper = { id: 3, limitMicro: null, admin: true };
  return { db, clock, settings, budget, anna, ben, keeper };
}
const scope = (s) => (e) => e instanceof LimitReached && e.scope === s;

test('the cost follows the price list', () => {
  assert.equal(cost(HAIKU, { input_tokens: 10_000, output_tokens: 1_000 }), 1_500);
  assert.equal(cost(SONNET, { input_tokens: 10_000, output_tokens: 1_000 }), 30_000);
  assert.equal(cost(HAIKU, { input_tokens: 200_000, output_tokens: 0 }), 100_000);
  assert.equal(cost(SONNET, { input_tokens: 0, cache_read_input_tokens: 10_000, cache_creation_input_tokens: 10_000, output_tokens: 0 }), 26_000);
  assert.equal(cost(HAIKU, { input_tokens: 1, output_tokens: 0 }), 1); // always rounded up
  assert.throws(() => cost('claude-other', { input_tokens: 1, output_tokens: 1 }), /price/);
});

test('two questions at once do not go over the limit', () => {
  const { budget, anna } = setup({ user: 10_000 });
  budget.reserve(anna, HAIKU, ASK);
  assert.throws(() => budget.reserve(anna, HAIKU, ASK), scope('user'));
});

test('once the first is settled the real cost counts, and one can go on', () => {
  const { budget, anna } = setup({ user: 10_000 });
  const id = budget.reserve(anna, HAIKU, ASK);
  budget.settle(id, { input_tokens: 10_000, output_tokens: 1_000 });
  budget.reserve(anna, HAIKU, ASK);
  assert.equal(budget.today().perUser.get(1), 8_500);
});

test('a call that never left is released', () => {
  const { budget, anna } = setup({ user: 10_000 });
  budget.release(budget.reserve(anna, HAIKU, ASK));
  assert.equal(budget.today().total, 0);
});

test('the total stops also those who have some left', () => {
  const { budget, anna, ben } = setup({ total: 10_000 });
  budget.reserve(anna, HAIKU, ASK);
  assert.throws(() => budget.reserve(ben, HAIKU, ASK), scope('total'));
});

test('the administrator does not stop and does not use up the total', () => {
  const { budget, anna, keeper } = setup({ user: 10_000, total: 10_000 });
  for (let i = 0; i < 5; i++) budget.reserve(keeper, HAIKU, ASK);
  budget.reserve(anna, HAIKU, ASK);
  const today = budget.today();
  assert.equal(today.total, 7_000);
  assert.equal(today.admin, 35_000);
});

test('a person’s own limit replaces the common one, even zero', () => {
  const { budget, anna, ben } = setup({ user: 1 });
  budget.reserve({ ...anna, limitMicro: 10_000 }, HAIKU, ASK);
  assert.throws(() => budget.reserve({ ...ben, limitMicro: 0 }, HAIKU, ASK), scope('user'));
});

test('a lowered limit holds at once', () => {
  const { budget, settings, anna } = setup();
  budget.reserve(anna, HAIKU, ASK);
  settings.set({ userLimit: 5_000 });
  assert.throws(() => budget.reserve(anna, HAIKU, ASK), scope('user'));
});

test('the day changes at midnight where the server lives, in winter and in summer', () => {
  process.env.TZ = 'Europe/Rome';
  for (const midnight of [Date.UTC(2027, 0, 10, 23), Date.UTC(2027, 6, 10, 22)]) {
    const { budget, anna, clock } = setup({ user: 10_000, t: midnight - 1000 });
    budget.reserve(anna, HAIKU, ASK);
    assert.throws(() => budget.reserve(anna, HAIKU, ASK), scope('user'));
    clock.t = midnight;
    budget.reserve(anna, HAIKU, ASK);
  }
});

test('a booking never settled still counts after a restart', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'family-')), 'app.db');
  const first = setup({ user: 10_000, file });
  first.budget.reserve(first.anna, HAIKU, ASK);
  first.db.close();
  const again = setup({ user: 10_000, file });
  assert.throws(() => again.budget.reserve(again.anna, HAIKU, ASK), scope('user'));
});

test('a clock that goes back does not give a new day', () => {
  const { budget, anna, clock } = setup({ user: 10_000 });
  budget.reserve(anna, HAIKU, ASK);
  clock.t -= 2 * 86_400_000;
  assert.throws(() => budget.reserve(anna, HAIKU, ASK), scope('user'));
});

test('the last 30 days add up, the administrator apart', () => {
  const { budget, anna, keeper, clock } = setup();
  budget.reserve(anna, HAIKU, ASK);
  clock.t += 5 * 86_400_000;
  budget.reserve(anna, HAIKU, ASK);
  budget.reserve(keeper, HAIKU, ASK);
  assert.deepEqual(budget.last30(), { total: 14_000, admin: 7_000 });
});

test('settings have first values and refuse wrong ones', () => {
  const s = new Settings(openDb(':memory:'));
  assert.deepEqual(s.all(), { chatOn: true, model: HAIKU, userLimit: 500_000, totalLimit: 2_000_000 });
  for (const bad of [{ userLimit: -1 }, { totalLimit: NaN }, { totalLimit: 1.5 }, { model: 'gpt' }]) assert.throws(() => s.set(bad));
  s.set({ chatOn: false, model: SONNET });
  assert.equal(s.all().chatOn, false);
  assert.equal(s.all().model, SONNET);
});
