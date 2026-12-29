import test from 'node:test';
import assert from 'node:assert/strict';
import en from '../src/lang/en.js';
import it from '../src/lang/it.js';
import { start, inItalian } from './helpers.js';

const shape = (o, at = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? shape(v, `${at}${k}.`) : [`${at}${k}: ${typeof v}`])).sort();

test('each language has the same words as the others', () => assert.deepEqual(shape(it), shape(en)));

test('the online part speaks the language of the archive', async () => {
  const s = await start({ archive: inItalian });
  assert.match(await (await s.as('nobody')('/login')).text(), /lang="it"[\s\S]*Accedi con Google/);
  const panel = await (await s.as('admin')('/admin')).text();
  assert.match(panel, /Richieste \(1\)/);
  assert.match(panel, /0,00 \$ su 2,00 \$/);
  assert.equal((await (await s.as('approved')('/me')).json()).words.signOut, 'Esci');
  assert.match(await (await s.post('admin')('/admin/add', { email: 'nothing' })).text(), /indirizzo email valido/);
  s.close();
});
