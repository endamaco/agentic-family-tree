import test from 'node:test';
import assert from 'node:assert/strict';
import { start, archive } from './helpers.js';

const ACTIONS = ['approve', 'reject', 'remove', 'add', 'person', 'settings'];
const status = (s, role) => s.users.get(s.ids[role]).status;

test('the panel exists only for the administrator', async () => {
  const s = await start();
  for (const role of ['approved', 'chatter']) {
    assert.equal((await s.as(role)('/admin')).status, 404);
    for (const a of ACTIONS) assert.equal((await s.post(role)(`/admin/${a}`, { id: s.ids.pending })).status, 404, a);
  }
  assert.equal((await s.post('nobody')('/admin/approve', { id: s.ids.pending })).status, 401);
  assert.equal(status(s, 'pending'), 'pending');
  assert.equal((await s.as('admin')('/admin')).status, 200);
  s.close();
});

test('following a link is not enough to approve', async () => {
  const s = await start();
  assert.equal((await s.as('admin')(`/admin/approve?id=${s.ids.pending}`)).status, 404);
  assert.equal(status(s, 'pending'), 'pending');
  s.close();
});

test('approving, twice or with the chat', async () => {
  const s = await start();
  for (let i = 0; i < 2; i++) assert.equal((await s.post('admin')('/admin/approve', { id: s.ids.pending })).status, 303);
  assert.equal(status(s, 'pending'), 'approved');
  assert.equal(s.users.get(s.ids.pending).chat, false);
  await s.post('admin')('/admin/approve', { id: s.ids.rejected, chat: '1' });
  assert.equal(status(s, 'rejected'), 'approved');
  assert.equal(s.users.get(s.ids.rejected).chat, true);
  s.close();
});

test('rejecting and removing access', async () => {
  const s = await start();
  await s.post('admin')('/admin/reject', { id: s.ids.pending });
  await s.post('admin')('/admin/remove', { id: s.ids.approved });
  assert.equal(status(s, 'pending'), 'rejected');
  assert.equal(status(s, 'approved'), 'revoked');
  assert.equal((await s.as('approved')('/data.js')).status, 401);
  const own = await s.post('admin')('/admin/remove', { id: s.ids.admin });
  assert.equal(own.status, 400);
  assert.match(await own.text(), /cannot be changed/);
  s.close();
});

test('adding an address in advance', async () => {
  const s = await start();
  await s.post('admin')('/admin/add', { email: 'Cousin@example.com' });
  assert.ok(s.users.list().some((u) => u.email === 'cousin@example.com' && u.status === 'approved'));
  assert.equal((await s.post('admin')('/admin/add', { email: 'nothing' })).status, 400);
  s.close();
});

test('chat, limit and card of a person', async () => {
  const s = await start();
  const person = archive.people[5].id;
  const save = (f) => s.post('admin')('/admin/person', { id: s.ids.approved, ...f });
  assert.equal((await save({ chat: '1', limit: '0.75', person })).status, 303);
  let u = s.users.get(s.ids.approved);
  assert.deepEqual([u.chat, u.limitMicro, u.personId], [true, 750_000, person]);
  await save({ limit: '0,5' }); // a comma works too
  assert.equal(s.users.get(s.ids.approved).limitMicro, 500_000);
  await save({ limit: '', person: '' });
  u = s.users.get(s.ids.approved);
  assert.deepEqual([u.chat, u.limitMicro, u.personId], [false, null, null]);
  for (const bad of [{ person: 'nobody' }, { limit: '-1' }, { limit: 'a lot' }, { limit: '1e9' }]) assert.equal((await save(bad)).status, 400, JSON.stringify(bad));
  s.close();
});

test('settings of the chat', async () => {
  const s = await start();
  const save = (f) => s.post('admin')('/admin/settings', { model: 'claude-haiku-5-5', user: '0.5', total: '2', ...f });
  assert.equal((await save({ on: '1', model: 'claude-sonnet-5-6', user: '1', total: '3.5' })).status, 303);
  assert.deepEqual(s.settings.all(), { chatOn: true, model: 'claude-sonnet-5-6', userLimit: 1_000_000, totalLimit: 3_500_000 });
  await save({});
  assert.equal(s.settings.all().chatOn, false);
  for (const bad of [{ model: 'gpt' }, { user: '-1' }, { total: '' }]) assert.equal((await save(bad)).status, 400);
  s.close();
});

test('a name written by a stranger stays text', async () => {
  const s = await start();
  s.users.signIn({ sub: 'bad', email: 'x@example.com', name: '<img src=x onerror=alert(1)>"\'' });
  const html = await (await s.as('admin')('/admin')).text();
  assert.ok(!html.includes('<img src=x'));
  assert.ok(html.includes('&lt;img src=x'));
  s.close();
});

test('the panel shows requests and spending, and says to tell people yourself', async () => {
  const s = await start();
  const id = s.budget.reserve({ id: s.ids.chatter, limitMicro: null }, 'claude-haiku-5-5', { tokensIn: 1000, maxOut: 100 });
  s.budget.settle(id, { input_tokens: 300_000, output_tokens: 0 });
  const html = await (await s.as('admin')('/admin')).text();
  assert.match(html, /pending@example\.com/);
  assert.match(html, /\$0\.15/);
  assert.match(html, /sends no emails/);
  s.close();
});
