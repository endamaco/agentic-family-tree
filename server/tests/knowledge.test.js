import test from 'node:test';
import assert from 'node:assert/strict';
import { Knowledge } from '../src/knowledge.js';
import { circle } from '../src/living.js';
import { archive, inItalian } from './helpers.js';

const k = new Knowledge(archive);
const nobody = k.for({ personId: null, all: false });
const root = archive.config.rootPerson;
const living = archive.people.filter((p) => p.living !== false);
const dead = archive.people.filter((p) => p.living === false);

test('searching ignores accents and capitals', () => {
  assert.deepEqual(nobody.search('BORGÓSELVA').map((r) => r.id), nobody.search('borgoselva').map((r) => r.id));
  assert.equal(nobody.search('vito selvani')[0].id, 'vito-selvani');
  assert.equal(nobody.search('When was Vito Selvani born?')[0].id, 'vito-selvani');
  assert.ok(nobody.search('Selvani').length <= 12);
  assert.deepEqual(nobody.search('xyzzy'), []);
  assert.deepEqual(nobody.search('   '), []);
});

test('every result has kind, id, title and excerpt', () => {
  const found = nobody.search('Borgoselva birth');
  assert.ok(found.length > 3);
  for (const r of found) {
    assert.ok(['person', 'document', 'lead', 'source', 'event', 'place', 'story'].includes(r.kind));
    assert.ok(r.id && r.title && r.excerpt.length <= 420);
  }
});

test('looking for somebody hidden does not reveal that they are there', () => {
  assert.deepEqual(nobody.search('Dee Marlow'), []);
  assert.deepEqual(nobody.search('a living person').filter((r) => /living person/.test(r.title)), []);
  assert.equal(nobody.card('dee-marlow'), null);
  assert.equal(nobody.has('person', 'dee-marlow'), false);
  assert.equal(nobody.kinship('dee-marlow', 'vito-selvani'), null);
});

test('the card of somebody who died has links with their grade, events and documents', () => {
  const card = nobody.card('joseph-selvani');
  assert.match(card, /Vito Selvani \(vito-selvani\), father\. Link Probable: The baptism names/);
  assert.match(card, /born 1915-03-22/);
  assert.match(card, /Partner:\n- Rose Carbonesi/);
  assert.match(card, /living children/);
  assert.match(card, /A-BAPTISM-1915/);
});

test('cards, leads, documents and parts of the story open with their id', () => {
  assert.match(nobody.card('L001'), /Suggested father of vito-selvani: Nicola Selvani/);
  assert.match(nobody.document('A-BIRTH-1884'), /Source S005/);
  assert.match(nobody.document('S006'), /index/);
  assert.match(nobody.document('paper'), /citizen/);
  assert.equal(nobody.card('nothing'), null);
  assert.equal(nobody.document('nothing'), null);
});

test('the program works out how people are related, in the language of the archive', () => {
  const mine = k.for({ personId: root, all: false });
  assert.match(mine.kinship(root, 'vito-selvani'), /Great-grandfather/);
  assert.match(new Knowledge(inItalian).for({ personId: root, all: false }).kinship(root, 'vito-selvani'), /Bisnonno/i);
  assert.match(nobody.kinship('vito-selvani', 'vito-selvani'), /same person/);
});

test('a relation that passes through somebody hidden does not name them', () => {
  for (const a of dead) for (const b of dead) {
    const text = nobody.kinship(a.id, b.id);
    for (const p of living) assert.ok(!new RegExp(`(?<!\\p{L})${p.given}(?!\\p{L})`, 'u').test(text), text);
  }
});

test('the overview is the same for all and holds only people who died', () => {
  assert.match(k.core, /vito-selvani/);
  for (const p of living) assert.ok(!k.core.includes(p.id), p.id);
});

test('the circle of the person writing has only names, dates and links', () => {
  const mine = k.for({ personId: root, all: false });
  for (const p of living) assert.equal(mine.circleText.includes(p.id), circle(archive, root).has(p.id), p.id);
  assert.match(mine.circleText, /The person writing is Nora Selvani/);
  assert.equal(nobody.circleText.includes('person writing is'), false);
});

test('the administrator can ask about anyone', () => {
  const all = k.for({ personId: root, all: true });
  for (const p of living) { assert.ok(all.card(p.id)); assert.ok(all.circleText.includes(p.id)); }
  assert.ok(all.search('Dee').length > 0);
});
