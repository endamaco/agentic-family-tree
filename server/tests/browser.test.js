/* Opens the real pages in a browser. The cookie travels as a header, because here there is no HTTPS. */
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { start, ADMIN, ORIGIN } from './helpers.js';
import { LimitReached } from '../src/budget.js';

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* not installed: skipped */ }
const skip = !chromium && 'Playwright is not installed';
let browser, s, reply;
const chat = { ask: async (o) => reply(o) };
before(async () => { if (skip) return; browser = await chromium.launch(); s = await start({ chat }); });
after(async () => { await browser?.close(); s?.close(); });

/** A page at the real address, answered by the server under test. */
async function open(role, where = '/', viewport = { width: 1280, height: 800 }) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 401/.test(m.text())) page.errors.push(m.text()); });
  page.role = role;
  await page.route('**/*', async (route) => {
    const q = route.request(), u = new URL(q.url());
    const r = await fetch(s.url + u.pathname + u.search, { method: q.method(), redirect: 'manual', body: q.postDataBuffer() ?? undefined, headers: { cookie: s.cookies[page.role] || '', ...(q.method() === 'POST' && { origin: ORIGIN, 'content-type': q.headers()['content-type'] }) } });
    await route.fulfill({ status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) });
  });
  await page.goto(ORIGIN + where);
  return page;
}
const ask = async (page, q) => { await page.getByLabel('Your question').fill(q); await page.getByRole('button', { name: 'Send' }).click(); };

test('without permission there is no chat button', { skip }, async () => {
  const page = await open('approved');
  await page.getByRole('button', { name: 'Account' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Ask' }).count(), 0);
  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('button', { name: 'Sign out' }).waitFor();
  assert.equal(await page.getByRole('link', { name: 'Panel' }).count(), 0);
  assert.deepEqual(page.errors, []);
});

test('question, answer and link to the card', { skip }, async () => {
  const seen = [];
  reply = async (o) => { seen.push(o); return { text: 'He was a **son** of [Vito Selvani](card:person/vito-selvani), perhaps.\n\n- one\n- two\n\n<img src=x onerror=alert(1)>' }; };
  const page = await open('chatter');
  await page.getByRole('button', { name: 'Ask' }).click();
  await page.getByText('Conversations are not saved').waitFor();
  await ask(page, 'Who was Joseph?');
  const answer = page.locator('.chat-answer').last();
  await answer.getByText('perhaps').waitFor();
  assert.equal(await answer.locator('strong').innerText(), 'son');
  assert.equal(await answer.locator('li').count(), 2);
  assert.equal(await answer.locator('img').count(), 0);
  assert.match(await answer.innerText(), /<img src=x/);
  await answer.getByRole('button', { name: 'Vito Selvani' }).click();
  await page.locator('#drawer:not([hidden])').getByRole('heading', { name: /Vito Selvani/ }).first().waitFor();
  assert.equal(await page.locator('#chat').isVisible(), true); // the card opens beside it
  await ask(page, 'And then?');
  await page.locator('.chat-answer').nth(1).waitFor();
  assert.deepEqual(seen[1].history.map((m) => m.role), ['user', 'assistant']);
  assert.deepEqual(page.errors, []);
});

test('on a phone the card covers the chat, and closing it goes back to the chat', { skip }, async () => {
  reply = async () => ({ text: '[Vito Selvani](card:person/vito-selvani)' });
  const page = await open('chatter', '/', { width: 390, height: 844 });
  await page.getByRole('button', { name: 'Ask' }).click();
  await ask(page, 'Who?');
  await page.locator('.chat-answer').getByRole('button').click();
  await page.locator('#drawer [data-close]').click();
  await page.locator('.chat-answer').getByRole('button').click(); // within reach again
  await page.locator('#drawer:not([hidden])').waitFor();
});

test('limit reached, then session over', { skip }, async () => {
  reply = async () => { throw new LimitReached('user'); };
  const page = await open('chatter');
  await page.getByRole('button', { name: 'Ask' }).click();
  await ask(page, 'Who was Joseph?');
  await page.getByText(/starts again at midnight/).waitFor();
  assert.equal(await page.getByLabel('Your question').inputValue(), 'Who was Joseph?'); // the question is not lost
  page.role = 'nobody';
  await ask(page, 'Again');
  await page.getByRole('link', { name: 'Sign in again' }).waitFor();
});

test('on a phone the chat closes and does not cover the controls', { skip }, async () => {
  const page = await open('chatter', '/', { width: 390, height: 844 });
  const boxes = await Promise.all(['Ask', 'Account'].map((name) => page.getByRole('button', { name }).boundingBox()));
  const others = await Promise.all(['.search-open', '.switcher', '.zoomer', '.masthead h1'].map((q) => page.locator(q).boundingBox()));
  for (const a of boxes) for (const b of others.filter(Boolean)) assert.ok(a.x >= b.x + b.width || b.x >= a.x + a.width || a.y >= b.y + b.height || b.y >= a.y + a.height, 'buttons cover each other');
  await page.getByRole('button', { name: 'Ask' }).click();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#chat').isVisible(), false);
});

test('on coming in the administrator sees who is waiting', { skip }, async () => {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const page = await open('admin', '/', viewport);
    const notice = page.locator('.online-notice');
    await notice.getByText('One person asks to come in').waitFor();
    assert.equal(await page.locator('.account-count').innerText(), '1');
    await notice.getByRole('button', { name: 'Close', exact: true }).click();
    assert.equal(await notice.isVisible(), false);
    await page.getByRole('button', { name: /Account/ }).click();
    await page.getByRole('link', { name: 'Panel (1)' }).waitFor();
    await page.reload();
    await notice.getByRole('link', { name: 'See' }).click();
    await page.getByRole('heading', { name: 'Requests (1)' }).waitFor();
    assert.deepEqual(page.errors, []);
  }
});

test('others see no notice', { skip }, async () => {
  const page = await open('approved');
  await page.getByRole('button', { name: 'Account' }).waitFor();
  assert.equal(await page.locator('.online-notice, .account-count').count(), 0);
});

test('the buttons work in a real browser, with nobody touching the headers', { skip }, async () => {
  const site = await start({ real: true, chat });
  const context = await browser.newContext();
  const home = `http://localhost:${new URL(site.url).port}/`;
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  site.google.begin = () => ({ url: `${home}google/return?code=c&state=state`, state: 'state', nonce: 'n', verifier: 'v' });
  site.google.next = { sub: 'admin', email: ADMIN, name: 'Name admin' };
  await page.goto(home);
  await page.getByRole('link', { name: 'Sign in with Google' }).click();
  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('link', { name: 'Panel' }).click();
  await page.getByRole('button', { name: 'Approve', exact: true }).first().click();
  await page.getByRole('heading', { name: 'Requests (0)' }).waitFor();
  assert.equal(site.users.get(site.ids.pending).status, 'approved');
  await page.goto(home);
  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('link', { name: 'Sign in with Google' }).waitFor();
  site.close();
});
