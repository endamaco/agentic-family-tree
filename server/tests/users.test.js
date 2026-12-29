import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { Users } from '../src/users.js';
import { Sessions } from '../src/sessions.js';
import { loadConfig } from '../src/config.js';

const ADMIN = 'keeper@example.com';
const DAY = 86_400_000;
function setup() {
  const clock = { t: Date.UTC(2027, 0, 10, 12) };
  const now = () => clock.t;
  const db = openDb(':memory:');
  const sessions = new Sessions(db, { now });
  const users = new Users(db, { adminEmail: ADMIN, now });
  return { db, users, sessions, clock };
}

test('somebody new waits, and is new only once', () => {
  const { users } = setup();
  const first = users.signIn({ sub: '1', email: 'Aunt@Example.com', name: 'Aunt' });
  assert.equal(first.user.status, 'pending');
  assert.equal(first.user.email, 'aunt@example.com');
  assert.equal(first.isNew, true);
  assert.equal(users.signIn({ sub: '1', email: 'aunt@example.com', name: 'Aunt' }).isNew, false);
  assert.equal(users.waiting(), 1);
});

test('the administrator comes in without approval and cannot be removed', () => {
  const { users } = setup();
  const { user } = users.signIn({ sub: '9', email: 'Keeper@example.com', name: 'M' });
  assert.equal(user.status, 'approved');
  assert.equal(users.isAdmin(user), true);
  assert.throws(() => users.setStatus(user.id, 'revoked'));
});

test('an address approved in advance comes in at once', () => {
  const { users } = setup();
  users.preApprove(' Uncle@example.com ');
  const { user, isNew } = users.signIn({ sub: '2', email: 'uncle@example.com', name: 'N' });
  assert.equal(user.status, 'approved');
  assert.equal(isNew, false);
});

test('approving in advance somebody who is already waiting approves them', () => {
  const { users } = setup();
  const { user } = users.signIn({ sub: '2', email: 'x@example.com', name: 'X' });
  users.preApprove('x@example.com');
  assert.equal(users.get(user.id).status, 'approved');
  assert.throws(() => users.preApprove('nothing'), (e) => e.word === 'notAnEmail');
});

test('the same address with another Google account does not inherit the access', () => {
  const { users } = setup();
  users.preApprove('a@example.com');
  users.signIn({ sub: '3', email: 'a@example.com', name: 'A' });
  assert.throws(() => users.signIn({ sub: '4', email: 'a@example.com', name: 'B' }), /account/);
});

test('removing access closes the sessions', () => {
  const { users, sessions } = setup();
  users.preApprove('a@example.com');
  const { user } = users.signIn({ sub: '3', email: 'a@example.com', name: 'A' });
  const token = sessions.create(user.id);
  assert.equal(sessions.find(token), user.id);
  assert.equal(users.setStatus(user.id, 'revoked'), true);
  assert.equal(users.setStatus(user.id, 'revoked'), false);
  assert.equal(sessions.find(token), null);
  assert.throws(() => users.setStatus(user.id, 'nothing'));
});

test('the database does not hold the session code, which ends after 30 days', () => {
  const { db, users, sessions, clock } = setup();
  const { user } = users.signIn({ sub: '1', email: 'z@example.com', name: 'Z' });
  const token = sessions.create(user.id);
  assert.ok(!JSON.stringify(db.prepare('select * from sessions').all()).includes(token));
  clock.t += 29 * DAY;
  assert.equal(sessions.find(token), user.id);
  clock.t += 2 * DAY;
  assert.equal(sessions.find(token), null);
});

test('permissions and limits change one at a time', () => {
  const { users } = setup();
  const { user } = users.signIn({ sub: '1', email: 'z@example.com', name: 'Z' });
  users.update(user.id, { chat: true });
  users.update(user.id, { personId: 'p1', limitMicro: 100 });
  const u = users.get(user.id);
  assert.deepEqual([u.chat, u.personId, u.limitMicro], [true, 'p1', 100]);
  users.update(user.id, { limitMicro: null });
  assert.equal(users.get(user.id).limitMicro, null);
  assert.equal(users.get(user.id).chat, true);
});

test('the settings say what is missing, and the address must be safe', () => {
  assert.throws(() => loadConfig({}), /BASE_URL/);
  const env = { BASE_URL: 'https://family.example/', ADMIN_EMAIL: ADMIN, GOOGLE_ID: 'g', GOOGLE_SECRET: 's' };
  const c = loadConfig(env);
  assert.equal(c.baseUrl, 'https://family.example');
  assert.equal(c.anthropicKey, null);
  for (const good of ['https://family.example/archive', 'http://localhost:3100']) assert.equal(loadConfig({ ...env, BASE_URL: good }).baseUrl, good);
  for (const bad of ['family.example', 'http://family.example', 'https://family.example/?a', 'https://family.example/a;b']) assert.throws(() => loadConfig({ ...env, BASE_URL: bad }), /BASE_URL/, bad);
});
