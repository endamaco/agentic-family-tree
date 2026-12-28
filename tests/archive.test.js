// Check the actual tree when a suggested ancestor becomes a linked person.
const test = require('node:test');
const assert = require('node:assert/strict');
const { kinship } = require('../site/js/kinship.js');
const fs = require('node:fs');
const path = require('node:path');

// Your archive if there is one, otherwise the invented example.
const root = path.join(__dirname, '..');
const data = path.join(root, fs.existsSync(path.join(root, 'data/config.json')) ? 'data' : 'example/data');
const read = (name) => JSON.parse(fs.readFileSync(path.join(data, `${name}.json`), 'utf8'));
const { rootPerson } = read('config');
const people = read('people'), links = read('links'), leads = read('leads');
const { rounds } = read('research');

const tree = kinship({ people, links }, rootPerson);
const slots = tree.leadSlots(leads);

test('every proposed ancestor is still reachable from the root', () => {
  const candidates = leads.filter((l) => l.grade === 'Possible' && l.candidate);
  const placed = new Set(slots.values());
  assert.deepEqual(candidates.filter((l) => !placed.has(l)).map((l) => l.id), []);
});

test('the latest research gives a next record for each missing parent', { skip: !rounds.length && 'no research yet' }, () => {
  const known = new Set([...people.map((p) => tree.number(p.id)).filter(Boolean), ...slots.keys()]);
  const open = new Set();
  for (const { number, record } of rounds.at(-1).openSlots) {
    assert.ok(!open.has(number), `Duplicate place ${number}`);
    assert.ok(known.has(Math.floor(number / 2)), `No child at place ${number}`);
    assert.ok(record.trim(), `Empty record at place ${number}`);
    open.add(number);
  }
  for (const child of known) {
    for (const n of [2 * child, 2 * child + 1]) {
      assert.ok(known.has(n) || open.has(n), `Missing next record at place ${n}`);
    }
  }
});
