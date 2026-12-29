/* Starts the real server with the invented family, a fake Google and a fake Claude. */
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../src/db.js';
import { Users } from '../src/users.js';
import { Sessions } from '../src/sessions.js';
import { Settings } from '../src/settings.js';
import { Budget } from '../src/budget.js';
import { loadFiles, loadArchive } from '../src/files.js';
import { createApp } from '../src/app.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '../..');
export const PUBLIC = path.join(here, '../public');
export const ORIGIN = 'https://family.example';
export const ADMIN = 'keeper@example.com';

/** The example as a site, in a temporary folder: a copy that holds a real family is never read. */
function exampleSite() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'family-site-'));
  process.once('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
  for (const name of ['index.html', 'styles.css', 'js', 'fonts', 'geo']) fs.cpSync(path.join(root, 'site', name), path.join(dir, name), { recursive: true });
  fs.cpSync(path.join(root, 'example/media'), path.join(dir, 'media'), { recursive: true });
  const data = path.join(root, 'example/data');
  const parts = fs.readdirSync(data).filter((f) => f.endsWith('.json')).map((f) => [path.basename(f, '.json'), JSON.parse(fs.readFileSync(path.join(data, f), 'utf8'))]);
  fs.writeFileSync(path.join(dir, 'data.js'), `window.ARCHIVE = ${JSON.stringify(Object.fromEntries(parts))};\n`);
  fs.writeFileSync(path.join(dir, 'own-map.js'), '');
  return dir;
}
export const SITE = exampleSite();
export const files = loadFiles(SITE, PUBLIC);
export const archive = loadArchive(SITE);
export const inItalian = { ...archive, config: { ...archive.config, language: 'it' } };

/** Google as the tests need it: `next` is who comes back. */
export function fakeGoogle() {
  return {
    next: null,
    begin() { return { url: 'https://accounts.google.com/fake', state: 'S'.repeat(20) + Math.random(), nonce: 'n', verifier: 'v' }; },
    async finish() { if (!this.next) throw new Error('no'); return this.next; },
  };
}

function freePort() {
  return new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
}

/** `real`: at its own address, for a browser that nobody helps with the headers. `at`: the folder of the address, '' or '/archive'. */
export async function start({ real = false, at = '', config: more = {}, ...overrides } = {}) {
  const db = openDb(':memory:');
  const port = real ? await freePort() : 0;
  const config = { baseUrl: `${real ? `http://localhost:${port}` : ORIGIN}${at}`, adminEmail: ADMIN, version: 'test', statusFile: '/does/not/exist', ...more };
  const users = new Users(db, { adminEmail: ADMIN });
  const sessions = new Sessions(db);
  const settings = new Settings(db);
  const budget = new Budget(db, { settings });
  const google = fakeGoogle();
  const app = createApp({ config, users, sessions, settings, budget, google, files, archive, chat: null, ...overrides });
  await new Promise((ok) => app.listen(port, '127.0.0.1', ok));
  app.unref(); // a failed test must not keep the process alive
  const url = `http://127.0.0.1:${app.address().port}`;

  const ids = {}, cookies = {};
  for (const role of ['pending', 'rejected', 'revoked', 'approved', 'chatter', 'admin']) {
    const { user } = users.signIn({ sub: role, email: role === 'admin' ? ADMIN : `${role}@example.com`, name: `Name ${role}` });
    ids[role] = user.id;
    if (role === 'approved' || role === 'chatter') users.setStatus(user.id, 'approved');
    else if (role !== 'pending' && role !== 'admin') users.setStatus(user.id, role);
    // Even a session left over from before must not open anything.
    cookies[role] = `__Secure-archive=${sessions.create(user.id)}`;
  }
  users.update(ids.chatter, { chat: true });

  const as = (role) => (where, options = {}) => fetch(url + where, {
    redirect: 'manual', ...options,
    headers: { ...(cookies[role] && { cookie: cookies[role] }), ...(options.method === 'POST' && { origin: ORIGIN }), ...options.headers },
  });
  const post = (role) => (where, fields) => as(role)(where, { method: 'POST', body: new URLSearchParams(fields) });
  return { url, as, post, ids, cookies, db, users, sessions, settings, budget, google, close: () => { app.closeAllConnections(); app.close(); } };
}
