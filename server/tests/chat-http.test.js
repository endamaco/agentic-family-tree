import test from 'node:test';
import assert from 'node:assert/strict';
import { start } from './helpers.js';
import { LimitReached } from '../src/budget.js';
import { Busy, Refused, Stopped, Unavailable } from '../src/chat.js';

const fakeChat = (ask) => ({ seen: [], ask(o) { this.seen.push(o); return ask(o); } });
const post = (s, role, body, extra = {}) => s.as(role)('/chat', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'content-type': 'application/json' }, ...extra });
const lines = async (r) => (await r.text()).trim().split('\n').map((l) => JSON.parse(l));
const who = ({ words, ...rest }) => rest;
const Q = { question: 'Who was he?', history: [] };

test('the chat is only for those who may use it', async () => {
  const chat = fakeChat(async () => ({ text: 'hello' }));
  const s = await start({ chat });
  assert.equal((await post(s, 'nobody', Q)).status, 401);
  assert.equal((await post(s, 'approved', Q)).status, 403);
  assert.equal(chat.seen.length, 0);
  assert.deepEqual(await lines(await post(s, 'chatter', Q)), [{ text: 'hello' }]);
  assert.deepEqual(await lines(await post(s, 'admin', Q)), [{ text: 'hello' }]);
  assert.equal(chat.seen[0].user.admin, false);
  assert.equal(chat.seen[1].user.admin, true);
  s.users.update(s.ids.chatter, { chat: false });
  assert.equal((await post(s, 'chatter', Q)).status, 403);
  s.close();
});

test('chat off or without a key: nobody sees it', async () => {
  const s = await start({ chat: fakeChat(async () => ({ text: 'x' })) });
  s.settings.set({ chatOn: false });
  assert.equal((await post(s, 'admin', Q)).status, 403);
  assert.equal((await (await s.as('chatter')('/me')).json()).chat, false);
  s.close();
  const none = await start({ chat: null });
  assert.equal((await post(none, 'chatter', Q)).status, 403);
  none.close();
});

test('/me says only what the page needs', async () => {
  const s = await start({ chat: fakeChat(async () => ({})) });
  assert.deepEqual(who(await (await s.as('chatter')('/me')).json()), { name: 'Name chatter', admin: false, chat: true });
  assert.deepEqual(who(await (await s.as('approved')('/me')).json()), { name: 'Name approved', admin: false, chat: false });
  assert.equal((await s.as('nobody')('/me')).status, 401);
  // Only the administrator knows how many people are waiting.
  const admin = async () => (await s.as('admin')('/me')).json();
  assert.deepEqual(who(await admin()), { name: 'Name admin', admin: true, chat: true, waiting: 1, failedUpdates: 0 });
  s.users.setStatus(s.ids.pending, 'rejected');
  assert.equal((await admin()).waiting, 0);
  s.close();
});

test('the steps arrive before the answer', async () => {
  const s = await start({ chat: fakeChat(async ({ onStep }) => { onStep('Searching'); return { text: 'here' }; }) });
  assert.deepEqual(await lines(await post(s, 'chatter', Q)), [{ step: 'Searching' }, { text: 'here' }]);
  s.close();
});

test('every problem has a clear message, without internal details', async () => {
  const cases = [[new LimitReached('user'), 'limit', /your limit.*midnight/i], [new LimitReached('total'), 'limit', /everybody.*midnight/i], [new Busy(), 'busy', /wait/i],
    [new Refused(), 'refused', /another way/i], [new Stopped(), 'stopped', /allowed/i], [new Unavailable('secret'), 'unavailable', /Try again/], [new TypeError('secret'), 'unavailable', /Try again/]];
  for (const [err, error, words] of cases) {
    const s = await start({ chat: fakeChat(async () => { throw err; }), log: () => {} });
    const [r] = await lines(await post(s, 'chatter', Q));
    assert.equal(r.error, error);
    assert.match(r.message, words);
    assert.ok(!r.message.includes('secret'));
    s.close();
  }
});

test('permission is checked again while Claude works', async () => {
  const seen = [];
  let s;
  const chat = fakeChat(async ({ stillAllowed }) => { seen.push(stillAllowed()); s.users.setStatus(s.ids.chatter, 'revoked'); seen.push(stillAllowed()); throw new Stopped(); });
  s = await start({ chat });
  await (await post(s, 'chatter', Q)).text();
  assert.deepEqual(seen, [true, false]);
  s.close();
});

test('requests that are malformed, too long or from elsewhere', async () => {
  const s = await start({ chat: fakeChat(async () => ({ text: 'x' })) });
  assert.equal((await post(s, 'chatter', '{')).status, 400);
  assert.equal((await post(s, 'chatter', 'null')).status, 400);
  assert.equal((await post(s, 'chatter', 'x'.repeat(70_000))).status, 413);
  assert.equal((await post(s, 'chatter', Q, { headers: { origin: 'https://elsewhere.example' } })).status, 403);
  s.close();
});

test('no question and no address ends up in the log', async () => {
  const logged = [];
  const s = await start({ chat: fakeChat(async () => { throw new TypeError('the question was Who was he?'); }), log: (...a) => logged.push(a.join(' ')) });
  await (await post(s, 'chatter', Q)).text();
  assert.equal(logged.length, 1);
  assert.ok(!/Who was|example\.com/.test(logged[0]));
  s.close();
});

test('session over while Claude works: sign in again', async () => {
  let s;
  s = await start({ chat: fakeChat(async () => { s.db.prepare('DELETE FROM sessions').run(); throw new Stopped(); }) });
  assert.equal((await lines(await post(s, 'chatter', Q)))[0].error, 'login');
  s.close();
});
