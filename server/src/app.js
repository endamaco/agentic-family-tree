/* Every request passes through here. What is open to everybody is the short list OPEN; the rest needs an approved person,
   and that is checked before looking at what was asked for. */
import fs from 'node:fs';
import http from 'node:http';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { failedUpdates, lastUpdates } from './updates.js';
import { SESSION_SECONDS } from './sessions.js';
import { BadQuestion, Busy, Refused, Stopped, Unavailable } from './chat.js';
import { Problem } from './users.js';
import { wordsFor } from './lang/index.js';
import { LimitReached } from './budget.js';
import { createPages } from './pages.js';

const SESSION = '__Secure-archive', LOGIN = '__Secure-archive-google';
const LOGIN_SECONDS = 600;
const MAX_BODY = 64 * 1024;

class HttpError extends Error { constructor(status, message = '') { super(message); this.status = status; } }

export function createApp({ config, users, sessions, settings, budget, google, files, archive, chat, log = console.error }) {
  const base = new URL(config.baseUrl);
  const here = `${config.baseUrl}/`;
  const ROOT = new URL(here).pathname; // '/' or, when it shares an address with something else, '/archive/'
  const COOKIE_PATH = ROOT.slice(0, -1) || '/';
  const RETURN = config.googleReturn || 'google/return';
  const words = wordsFor(archive);
  const pages = createPages({ root: ROOT, words });
  const people = new Set(archive.people.map((p) => p.id));
  const HEADERS = {
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Resource-Policy': 'same-origin',
    // Scripts from the rest of the address, if something else lives there, are not allowed here either.
    'Content-Security-Policy': `default-src 'none'; script-src ${here}; style-src ${here} 'unsafe-inline'; img-src ${here} data:; font-src ${here}; connect-src ${here}; form-action ${here}; base-uri 'none'; frame-ancestors 'none'`,
  };

  /* The sign-in in progress travels in a signed cookie. A restart only means signing in again. */
  const key = randomBytes(32);
  const used = new Map();
  const sign = (text) => createHmac('sha256', key).update(text).digest('base64url');
  const seal = (value) => { const text = Buffer.from(JSON.stringify(value)).toString('base64url'); return `${text}.${sign(text)}`; };
  function unseal(sealed) {
    const [text, mark = ''] = String(sealed ?? '').split('.');
    const good = Buffer.from(sign(text)), got = Buffer.from(mark);
    if (good.length !== got.length || !timingSafeEqual(good, got)) return null;
    const value = JSON.parse(Buffer.from(text, 'base64url'));
    return value.expires > Date.now() ? value : null;
  }
  function once(state) {
    for (const [s, t] of used) if (t < Date.now()) used.delete(s);
    if (used.has(state)) return false;
    used.set(state, Date.now() + LOGIN_SECONDS * 1000);
    return true;
  }

  const cookie = (name, value, path, seconds) => `${name}=${value}; Path=${path}; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`;
  const send = (res, status, type, body, extra = {}) => { res.writeHead(status, { 'Content-Type': type, 'Content-Length': Buffer.byteLength(body), ...extra }); res.end(body); };
  const html = (res, status, body, extra) => send(res, status, 'text/html; charset=utf-8', body, extra);
  const text = (res, status, body) => send(res, status, 'text/plain; charset=utf-8', body);
  const go = (res, status, where, extra = {}) => { res.writeHead(status, { Location: where, 'Content-Length': 0, ...extra }); res.end(); };

  function cookies(req) {
    return Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim()).filter(Boolean).map((c) => {
      const i = c.indexOf('='); return [c.slice(0, i), c.slice(i + 1)];
    }));
  }
  /** Forms sent under no-referrer carry «Origin: null»; then the browser's own Sec-Fetch-Site says where they come from. */
  const fromHere = ({ headers }) => headers.origin === base.origin || (headers.origin === 'null' && headers['sec-fetch-site'] === 'same-origin');
  /** The approved person behind a request, looked up afresh every time. */
  function visitor(req) {
    const id = sessions.find(cookies(req)[SESSION]);
    const user = id && users.get(id);
    return user?.status === 'approved' ? { ...user, admin: users.isAdmin(user) } : null;
  }
  async function body(req) {
    const chunks = [];
    let size = 0;
    for await (const c of req) {
      size += c.length;
      if (size > MAX_BODY) throw new HttpError(413);
      chunks.push(c);
    }
    return Buffer.concat(chunks).toString('utf8');
  }
  const form = async (req) => Object.fromEntries(new URLSearchParams(await body(req)));

  /* ---- open to everybody ---- */
  function startLogin(req, res) {
    const { url, state, nonce, verifier } = google.begin();
    const sealed = seal({ state, nonce, verifier, expires: Date.now() + LOGIN_SECONDS * 1000 });
    go(res, 302, url, { 'Set-Cookie': cookie(LOGIN, sealed, COOKIE_PATH, LOGIN_SECONDS) });
  }
  async function finishLogin(req, res, query) {
    const clear = cookie(LOGIN, '', COOKIE_PATH, 0);
    let user;
    try {
      const login = unseal(cookies(req)[LOGIN]);
      if (!login || !query.get('code') || query.get('state') !== login.state || !once(login.state)) throw new Error('Not a valid return');
      user = users.signIn(await google.finish({ code: query.get('code'), nonce: login.nonce, verifier: login.verifier })).user;
    } catch {
      return html(res, 400, pages.failed(), { 'Set-Cookie': clear });
    }
    if (user.status === 'pending') return html(res, 403, pages.waiting(), { 'Set-Cookie': clear });
    if (user.status !== 'approved') return html(res, 403, pages.refused(), { 'Set-Cookie': clear });
    go(res, 303, ROOT, { 'Set-Cookie': [clear, cookie(SESSION, sessions.create(user.id), COOKIE_PATH, SESSION_SECONDS)] });
  }
  const OPEN = {
    'GET login': (req, res) => html(res, 200, pages.login()),
    'GET google': startLogin,
    [`GET ${RETURN}`]: finishLogin,
    'GET health': (req, res) => text(res, 200, 'ok'),
    'GET pages.css': (req, res) => file(res, files.get('pages.css')),
    'POST logout': (req, res) => {
      sessions.remove(cookies(req)[SESSION]);
      go(res, 303, `${ROOT}login`, { 'Set-Cookie': cookie(SESSION, '', COOKIE_PATH, 0) });
    },
  };

  /* ---- approved people ---- */
  function file(res, entry) {
    if (entry.body) return send(res, 200, entry.type, entry.body);
    const size = fs.statSync(entry.file).size;
    res.writeHead(200, { 'Content-Type': entry.type, 'Content-Length': size });
    if (res.req.method === 'HEAD') return res.end();
    fs.createReadStream(entry.file).on('error', () => res.destroy()).pipe(res);
  }

  const canChat = (user) => !!chat && settings.all().chatOn && !!user && (user.admin || user.chat);
  const PROBLEMS = [
    [LimitReached, (e) => ['limit', words.chat[`${e.scope}Limit`]]],
    [Busy, () => ['busy', words.chat.busy]],
    [Refused, () => ['refused', words.chat.refused]],
    [Stopped, () => ['stopped', words.chat.stopped]],
  ];
  /** Answers one JSON object a line: the steps as they happen, then the answer or what went wrong. */
  async function converse(req, res, user) {
    if (!canChat(user)) throw new HttpError(403);
    let asked;
    try { asked = JSON.parse(await body(req)); } catch (e) { throw e instanceof HttpError ? e : new HttpError(400); }
    if (!asked || typeof asked !== 'object') throw new HttpError(400);
    const line = (value) => {
      if (res.destroyed) return;
      if (!res.headersSent) res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8' });
      res.write(`${JSON.stringify(value)}\n`);
    };
    try {
      // Closing the page also stops the spending.
      const stillAllowed = () => !res.destroyed && canChat(visitor(req));
      line(await chat.ask({ user, question: asked.question, history: asked.history, stillAllowed, onStep: (step) => line({ step }) }));
    } catch (err) {
      if (err instanceof BadQuestion) throw new HttpError(400);
      const known = PROBLEMS.find(([kind]) => err instanceof kind);
      // Only our own words go in the log, never what was asked.
      if (!known) log(`Chat: ${err instanceof Unavailable ? err.message : err.name}`);
      const [error, message] = !visitor(req) ? ['login', words.chat.login] : known ? known[1](err) : ['unavailable', words.chat.unavailable];
      line({ error, message });
    }
    res.end();
  }

  /* ---- the administrator ---- */
  function micro(value) {
    const s = String(value ?? '').trim().replace(',', '.');
    if (!/^\d{1,4}(\.\d{1,4})?$/.test(s)) throw new HttpError(400, words.problems.amount);
    return Math.round(Number(s) * 1e6);
  }
  function target(fields) {
    const user = users.get(Number(fields.id));
    if (!user) throw new HttpError(400, words.problems.gone);
    return user;
  }
  function change(work) {
    try { return work(); } catch (e) { throw e instanceof HttpError ? e : new HttpError(400, words.problems[e instanceof Problem ? e.word : 'badValue']); }
  }
  const ACTIONS = {
    approve: (f) => {
      const user = target(f);
      if (f.chat) users.update(user.id, { chat: true });
      users.setStatus(user.id, 'approved');
    },
    reject: (f) => users.setStatus(target(f).id, 'rejected'),
    remove: (f) => users.setStatus(target(f).id, 'revoked'),
    add: (f) => users.preApprove(f.email),
    person: (f) => {
      const user = target(f);
      if (f.person && !people.has(f.person)) throw new HttpError(400, words.problems.noSuchCard);
      users.update(user.id, { chat: !!f.chat, personId: f.person || null, limitMicro: f.limit?.trim() ? micro(f.limit) : null });
    },
    settings: (f) => settings.set({ chatOn: !!f.on, model: f.model, userLimit: micro(f.user), totalLimit: micro(f.total) }),
  };
  async function admin(req, res, route) {
    if (route === 'admin' && req.method !== 'POST') {
      return html(res, 200, pages.admin({
        users: users.list(), isAdmin: (u) => users.isAdmin(u), settings: settings.all(), today: budget.today(), last30: budget.last30(),
        people: archive.people, update: lastUpdates(config.statusFile), version: config.version, chatReady: !!chat,
      }));
    }
    const action = route.slice('admin/'.length);
    if (req.method !== 'POST' || !Object.hasOwn(ACTIONS, action)) throw new HttpError(404);
    const fields = await form(req);
    change(() => ACTIONS[action](fields));
    go(res, 303, `${ROOT}admin`);
  }

  async function handle(req, res) {
    if (!['GET', 'HEAD', 'POST'].includes(req.method)) throw new HttpError(405);
    const url = new URL(req.url, 'http://inside');
    if (`${url.pathname}/` === ROOT) return go(res, 301, ROOT);
    if (!url.pathname.startsWith(ROOT)) throw new HttpError(404);
    let route;
    try { route = decodeURIComponent(url.pathname.slice(ROOT.length)); } catch { throw new HttpError(400); }
    if (req.method === 'POST' && !fromHere(req)) throw new HttpError(403);

    const verb = req.method === 'POST' ? 'POST' : 'GET';
    if (Object.hasOwn(OPEN, `${verb} ${route}`)) return OPEN[`${verb} ${route}`](req, res, url.searchParams);

    const user = visitor(req);
    // Somebody opened a page, by a link or by hand: an address that no longer exists leads back in.
    const page = verb === 'GET' && !route.includes('.') && (req.headers.accept || '').includes('text/html');
    if (!user) {
      if (page || (verb === 'GET' && (route === '' || route === 'admin'))) return go(res, 302, `${ROOT}login`);
      throw new HttpError(401);
    }
    if (route === 'admin' || route.startsWith('admin/')) {
      if (!user.admin) throw new HttpError(404);
      return admin(req, res, route);
    }
    if (verb === 'GET' && route === 'me') {
      const news = user.admin && { waiting: users.waiting(), failedUpdates: failedUpdates(config.statusFile) };
      return send(res, 200, 'application/json', JSON.stringify({ name: user.name, admin: user.admin, chat: canChat(user), ...news, words: words.page }));
    }
    if (verb === 'POST' && route === 'chat') return converse(req, res, user);
    if (route === '') { users.seen(user.id); route = 'index.html'; }
    if (page && !files.has(route)) return go(res, 302, ROOT);
    if (verb !== 'GET' || !files.has(route)) throw new HttpError(404);
    file(res, files.get(route));
  }

  const server = http.createServer((req, res) => {
    for (const [k, v] of Object.entries(HEADERS)) res.setHeader(k, v);
    handle(req, res).catch((err) => {
      if (res.headersSent) return res.destroy();
      if (!(err instanceof HttpError)) { log(`Internal error: ${err.name} ${err.code || ''}`); return text(res, 500, words.status[500]); }
      if (err.status === 413) res.setHeader('Connection', 'close');
      if (err.message && err.status === 400) return html(res, 400, pages.message(err.message));
      text(res, err.status, words.status[err.status]);
    });
  });
  server.requestTimeout = 30_000;
  return server;
}
