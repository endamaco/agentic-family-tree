import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { start, files, ORIGIN } from './helpers.js';

let s;
before(async () => { s = await start(); });
after(() => s.close());

const PRIVATE_WORDS = /selvani|holloran|carbonesi|drayburn/i;

test('no file of the site leaves without an approved sign-in', async () => {
  assert.ok(files.size > 40);
  for (const role of ['nobody', 'pending', 'rejected', 'revoked']) {
    for (const path of ['', 'index.html', 'admin', 'me', 'does-not-exist', ...files.keys()]) {
      if (path === 'pages.css') continue;
      const r = await s.as(role)(`/${path}`);
      assert.ok([302, 401].includes(r.status), `${role} ${path}: ${r.status}`);
      assert.ok(!PRIVATE_WORDS.test(await r.text()), `${role} ${path}`);
    }
  }
});

test('HEAD and odd methods do not get around the check', async () => {
  for (const method of ['HEAD', 'OPTIONS', 'PUT', 'DELETE', 'PATCH']) {
    const r = await s.as('nobody')('/data.js', { method });
    assert.ok([401, 405].includes(r.status), `${method}: ${r.status}`);
    assert.equal(r.headers.get('content-length') > 200, false);
  }
});

test('approved people receive the site, the data and the pictures, never stored', async () => {
  const photo = [...files.keys()].find((k) => k.endsWith('.jpg'));
  for (const [path, type] of [['', 'text/html'], ['data.js', 'text/javascript'], ['styles.css', 'text/css'], [photo, 'image/jpeg']]) {
    const r = await s.as('approved')(`/${path}`);
    assert.equal(r.status, 200, path);
    assert.ok(r.headers.get('content-type').startsWith(type), path);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.ok((await r.arrayBuffer()).byteLength > 100);
  }
});

test('the page receives the online additions', async () => {
  const html = await (await s.as('approved')('/')).text();
  assert.match(html, /<script src="online\.js"><\/script>\s*<\/body>/);
  assert.match(html, /href="online\.css"/);
});

test('made-up paths read no other file', async () => {
  const raw = (path) => new Promise((ok, no) => {
    const { port, hostname } = new URL(s.url);
    const c = net.connect(port, hostname, () => c.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nCookie: ${s.cookies.approved}\r\nConnection: close\r\n\r\n`));
    let out = ''; c.on('data', (d) => { out += d; }); c.on('end', () => ok(out)); c.on('error', no);
  });
  for (const p of ['../data/private/living.json', '%2e%2e%2fdata/private/living.json', '..%2f..%2fetc/passwd', '%00', '%zz', '/etc/passwd', 'data/private/living.json', '__proto__', '.git/config', 'media/']) {
    const status = (await raw(`/${p}`)).split(' ')[1];
    assert.ok(['400', '404'].includes(status), `${p}: ${status}`);
  }
});

test('a change sent from another site is refused', async () => {
  for (const origin of ['https://elsewhere.example', 'null', '']) {
    const r = await s.as('admin')('/admin/add', { method: 'POST', body: new URLSearchParams({ email: 'x@y.example' }), headers: { origin } });
    assert.equal(r.status, 403);
  }
});

test('the safety headers are always there', async () => {
  for (const [role, path] of [['nobody', 'login'], ['nobody', 'data.js'], ['approved', ''], ['approved', 'nothing'], ['nobody', 'health']]) {
    const h = (await s.as(role)(`/${path}`)).headers;
    assert.equal(h.get('cache-control'), 'no-store', path);
    assert.match(h.get('x-robots-tag'), /noindex/);
    assert.equal(h.get('x-content-type-options'), 'nosniff');
    assert.equal(h.get('referrer-policy'), 'no-referrer');
    const csp = h.get('content-security-policy');
    assert.match(csp, /frame-ancestors 'none'/);
    assert.ok(csp.includes(`script-src ${ORIGIN}/;`));
  }
});

test('the open pages do not say whose archive it is', async () => {
  const r = await s.as('nobody')('/login');
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /<title>Family archive<\/title>/);
  assert.match(html, /Sign in with Google/);
  assert.ok(!PRIVATE_WORDS.test(html));
  assert.equal(await (await s.as('nobody')('/health')).text(), 'ok');
  assert.ok(!PRIVATE_WORDS.test(await (await s.as('nobody')('/pages.css')).text()));
  assert.equal((await s.as('nobody')('/')).headers.get('location'), '/login');
});

test('an old or mistyped address, opened in a browser, leads back in', async () => {
  const headers = { accept: 'text/html,application/xhtml+xml,*/*;q=0.8' };
  const open = (role, path, more) => s.as(role)(path, { headers, ...more });
  assert.equal((await open('nobody', '/old-login')).headers.get('location'), '/login');
  assert.equal((await open('approved', '/old-login')).headers.get('location'), '/');
  for (const path of ['/data.js', '/me']) assert.equal((await s.as('nobody')(path)).status, 401, path);
  assert.equal((await open('nobody', '/data.js')).status, 401); // the check in docs/online-site.md
  assert.equal((await open('approved', '/admin')).status, 404);
  assert.equal((await open('approved', '/admin/approve')).status, 404);
  assert.equal((await s.as('approved')('/old-login')).status, 404); // a program, not a person
});

test('it can share an address with something else, in a folder of its own', async () => {
  const t = await start({ at: '/archive', config: { googleReturn: 'google/back' } });
  assert.equal((await t.as('nobody')('/archive')).headers.get('location'), '/archive/');
  assert.equal((await t.as('nobody')('/archive/')).headers.get('location'), '/archive/login');
  assert.match(await (await t.as('nobody')('/archive/login')).text(), /href="\/archive\/google"/);
  assert.equal((await t.as('approved')('/archive/data.js')).status, 200);
  for (const outside of ['/', '/data.js', '/archivex', '/login']) assert.equal((await t.as('approved')(outside)).status, 404, outside);
  const r = await t.as('nobody')('/archive/login');
  assert.ok(r.headers.get('content-security-policy').includes(`script-src ${ORIGIN}/archive/;`));
  assert.equal((await t.as('nobody')('/archive/google/back')).status, 400); // open, but nobody started a sign-in
  assert.match((await t.post('approved')('/archive/logout', {})).headers.get('set-cookie'), /Path=\/archive;/);
  t.close();
});

test('removing access holds from the next request', async () => {
  const t = await start();
  assert.equal((await t.as('approved')('/data.js')).status, 200);
  t.db.prepare("UPDATE users SET status = 'revoked' WHERE id = ?").run(t.ids.approved); // the session stays, on purpose
  assert.equal((await t.as('approved')('/data.js')).status, 401);
  t.close();
});

test('a body that is too big is refused', async () => {
  const r = await s.as('admin')('/admin/add', { method: 'POST', body: 'x'.repeat(70_000) });
  assert.equal(r.status, 413);
});

test('a form without an Origin counts only if the browser says it comes from here', async () => {
  const t = await start();
  const out = (headers) => t.as('approved')('/logout', { method: 'POST', headers });
  for (const site of ['cross-site', 'same-site', 'none']) assert.equal((await out({ origin: 'null', 'sec-fetch-site': site })).status, 403, site);
  assert.equal((await out({ origin: 'null' })).status, 403);
  assert.equal((await out({ origin: 'https://elsewhere.example', 'sec-fetch-site': 'same-origin' })).status, 403);
  assert.equal((await out({ origin: 'null', 'sec-fetch-site': 'same-origin' })).status, 303);
  t.close();
});
