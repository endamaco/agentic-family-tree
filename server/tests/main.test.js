import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { SITE } from './helpers.js';
import { failedUpdates } from '../src/updates.js';

const cwd = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'family-'));
const env = (more) => ({ PATH: process.env.PATH, BASE_URL: 'https://family.example', ADMIN_EMAIL: 'keeper@example.com', GOOGLE_ID: 'i', GOOGLE_SECRET: 's', SITE_DIR: SITE, PORT: '0', ...more });

test('it starts, answers and closes in good order', async () => {
  const data = dir();
  const p = spawn(process.execPath, ['src/main.js'], { cwd, env: env({ DATA_DIR: data }) });
  let out = '';
  const port = await new Promise((ok, no) => {
    p.stdout.on('data', (d) => { out += d; const m = out.match(/port (\d+)/); if (m) ok(m[1]); });
    p.stderr.on('data', (d) => { out += d; });
    p.on('exit', () => no(new Error(out)));
  });
  assert.equal(await (await fetch(`http://127.0.0.1:${port}/health`)).text(), 'ok');
  assert.equal((await fetch(`http://127.0.0.1:${port}/data.js`, { redirect: 'manual' })).status, 401);
  p.removeAllListeners('exit');
  p.kill('SIGTERM');
  const [code] = await once(p, 'exit');
  assert.equal(code, 0);
  assert.ok(fs.existsSync(path.join(data, 'app.db')));
  assert.ok(!out.includes('keeper@'));
});

test('without its settings it says what is missing, not what is there', async () => {
  const p = spawn(process.execPath, ['src/main.js'], { cwd, env: env({ DATA_DIR: dir(), GOOGLE_ID: '', GOOGLE_SECRET: 'very-secret' }) });
  let err = '';
  p.stderr.on('data', (d) => { err += d; });
  const [code] = await once(p, 'exit');
  assert.equal(code, 1);
  assert.match(err, /GOOGLE_ID/);
  assert.ok(!err.includes('very-secret'));
});

test('it knows which updates did not work', () => {
  const statusFile = path.join(dir(), 'update.json');
  const write = (state) => fs.writeFileSync(statusFile, JSON.stringify(state));
  assert.equal(failedUpdates(statusFile), 0); // not there yet
  write({ archive: { version: 'v2', at: 'x', ok: false }, other: { version: 'r1', at: 'x', ok: true } });
  assert.equal(failedUpdates(statusFile), 1);
  write({ archive: { version: 'v3', at: 'x', ok: true } });
  assert.equal(failedUpdates(statusFile), 0);
  fs.writeFileSync(statusFile, '{broken');
  assert.equal(failedUpdates(statusFile), 0);
});
