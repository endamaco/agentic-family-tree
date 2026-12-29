import test from 'node:test';
import assert from 'node:assert/strict';
import { Google } from '../src/google.js';
import { start, ADMIN } from './helpers.js';

const REDIRECT = 'https://family.example/google/return';
const claims = { sub: '1', email: 'aunt@example.com', email_verified: true, name: 'Aunt' };
function google(payload) {
  const g = new Google({ id: 'client', secret: 's', redirectUri: REDIRECT });
  const calls = {};
  g.client.getToken = async (o) => { calls.token = o; return { tokens: { id_token: 'T' } }; };
  g.client.verifyIdToken = async (o) => { calls.verify = o; return { getPayload: () => payload }; };
  return { g, calls };
}

test('Google is asked only for name and address, with the three protections', () => {
  const { url, state, nonce } = google().g.begin();
  const q = new URL(url).searchParams;
  assert.equal(new URL(url).host, 'accounts.google.com');
  assert.equal(q.get('scope'), 'openid email profile');
  assert.equal(q.get('redirect_uri'), REDIRECT);
  assert.equal(q.get('state'), state);
  assert.equal(q.get('nonce'), nonce);
  assert.equal(q.get('code_challenge_method'), 'S256');
  assert.ok(q.get('code_challenge').length > 30);
  assert.ok(state.length > 30);
});

test('only a verified address counts, with the code of this request', async () => {
  const { g, calls } = google({ ...claims, nonce: 'N' });
  assert.deepEqual(await g.finish({ code: 'c', nonce: 'N', verifier: 'V' }), { sub: '1', email: 'aunt@example.com', name: 'Aunt' });
  assert.equal(calls.verify.audience, 'client');
  assert.equal(calls.token.codeVerifier, 'V');
  await assert.rejects(google({ ...claims, nonce: 'other' }).g.finish({ code: 'c', nonce: 'N', verifier: 'V' }));
  for (const email_verified of [false, undefined, 'true'])
    await assert.rejects(google({ ...claims, nonce: 'N', email_verified }).g.finish({ code: 'c', nonce: 'N', verifier: 'V' }));
});

/** There and back, as the browser does it. */
async function login(s, who, tamper = {}) {
  s.google.next = who;
  const out = await s.as('nobody')('/google');
  const cookie = out.headers.get('set-cookie');
  const state = tamper.state ?? decodeState(cookie);
  return s.as('nobody')(`/google/return?code=c&state=${encodeURIComponent(state)}`, { headers: tamper.noCookie ? {} : { cookie: tamper.cookie ?? cookie.split(';')[0] } });
}
const decodeState = (cookie) => JSON.parse(Buffer.from(cookie.split('=')[1].split('.')[0], 'base64url')).state;
const session = (r) => /__Secure-archive=[^;]{20,}/.test(r.headers.get('set-cookie') || '');

test('somebody new sees “Request sent”, and there is one request only', async () => {
  const s = await start();
  const aunt = { sub: 'z', email: 'aunt@example.com', name: 'Aunt' };
  for (let i = 0; i < 2; i++) {
    const r = await login(s, aunt);
    assert.equal(session(r), false);
    assert.match(await r.text(), /Request sent/);
  }
  assert.equal(s.users.list().filter((u) => u.email === aunt.email && u.status === 'pending').length, 1);
  s.close();
});

test('approved people and the administrator come in, rejected and revoked do not', async () => {
  const s = await start();
  for (const [sub, email] of [['approved', 'approved@example.com'], ['admin', ADMIN]]) {
    const r = await login(s, { sub, email, name: 'N' });
    assert.equal(r.status, 303);
    assert.equal(r.headers.get('location'), '/');
    const c = r.headers.getSetCookie().find((x) => x.startsWith('__Secure-archive='));
    for (const part of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/;', 'Max-Age=2592000']) assert.ok(c.includes(part), part);
  }
  for (const role of ['rejected', 'revoked']) {
    const r = await login(s, { sub: role, email: `${role}@example.com`, name: 'N' });
    assert.equal(session(r), false);
    assert.match(await r.text(), /No access/);
  }
  s.close();
});

test('a return that is false, has no cookie or was already used lets nobody in', async () => {
  const s = await start();
  const who = { sub: 'approved', email: 'approved@example.com', name: 'N' };
  for (const tamper of [{ state: 'false' }, { noCookie: true }, { cookie: '__Secure-archive-google=abc.def' }]) {
    const r = await login(s, who, tamper);
    assert.equal(session(r), false);
    assert.match(await r.text(), /sign-in did not work/);
  }
  s.google.next = who;
  const out = await s.as('nobody')('/google');
  const cookie = out.headers.get('set-cookie').split(';')[0];
  const back = () => s.as('nobody')(`/google/return?code=c&state=${encodeURIComponent(decodeState(cookie))}`, { headers: { cookie } });
  assert.equal(session(await back()), true);
  assert.equal(session(await back()), false);
  s.close();
});

test('signing out closes the session', async () => {
  const s = await start();
  const r = await s.post('approved')('/logout', {});
  assert.equal(r.status, 303);
  assert.match(r.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal((await s.as('approved')('/data.js')).status, 401);
  s.close();
});
