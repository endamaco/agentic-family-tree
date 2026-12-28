// The site speaks more than one language: every file has the same words. Run: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const en = require('../site/js/lang/en.js');
const it = require('../site/js/lang/it.js');
const { kinship } = require('../site/js/kinship.js');

const shape = (o, at = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v)
  ? shape(v, `${at}${k}.`) : [`${at}${k}: ${Array.isArray(v) ? 'list' : typeof v}`])).sort();

test('each language has the same words as the others', () => assert.deepEqual(shape(it), shape(en)));

const person = (id, sex) => ({ id, sex, given: id, surname: 'T' });
const link = (child, parent, role) => ({ child, parent, role });
const line = ['me', 'dad', 'g2', 'g3', 'g4', 'g5'];
const tree = kinship({
  config: { language: 'en' },
  people: [...line.map((id) => person(id, 'M')), ...['mum', 'gm', 'sis', 'aunt', 'gaunt', 'ggaunt'].map((id) => person(id, 'F')),
    ...['cousin', 'removed', 'second', 'kid', 'grandkid', 'nephew', 'gnephew'].map((id) => person(id, 'M')), person('wife', 'F'), person('stranger', 'M'), person('mystery')],
  links: [...line.slice(1).map((p, i) => link(line[i], p, 'father')), link('me', 'mum', 'mother'), link('mum', 'gm', 'mother'), link('sis', 'dad', 'father'),
    link('aunt', 'g2', 'father'), link('gaunt', 'g3', 'father'), link('ggaunt', 'g4', 'father'), link('cousin', 'aunt', 'mother'), link('removed', 'cousin', 'father'),
    link('fc', 'gaunt', 'mother'), link('second', 'fc', 'father'), link('kid', 'me', 'father'), link('kid', 'wife', 'mother'), link('grandkid', 'kid', 'father'),
    link('nephew', 'sis', 'mother'), link('gnephew', 'nephew', 'father'), link('mystery', 'g2', 'father')],
}, 'me');

test('relatives are named in English', () => {
  const expected = { me: 'You', dad: 'Father', mum: 'Mother', g2: 'Paternal grandfather', gm: 'Maternal grandmother', g3: 'Great-grandfather', g4: 'Great-great-grandfather',
    g5: '3× great-grandfather', sis: 'Sister', aunt: 'Aunt', gaunt: 'Great-aunt', ggaunt: 'Great-great-aunt', cousin: 'First cousin', removed: 'First cousin once removed',
    fc: 'First cousin once removed', second: 'Second cousin', kid: 'Son', grandkid: 'Grandson', nephew: 'Nephew', gnephew: 'Great-nephew', mystery: 'Aunt or uncle',
    wife: 'Mother of kid', stranger: 'In the archive' };
  for (const [id, label] of Object.entries(expected)) assert.equal(tree.label(id), label, id);
});

test('dates and empty places read in English', () => {
  assert.equal(en.date('1921-04-14'), '14 April 1921');
  assert.equal(en.date('1921-04'), 'April 1921');
  assert.equal(en.livingBorn('F', '1964-02-05'), 'Living, born on 5 February 1964');
  assert.equal(en.livingBorn('F', '1964'), 'Living, born in 1964');
  assert.equal(en.slotName(2), 'Your father');
  assert.equal(en.slotName(5), 'Your father’s mother');
  assert.equal(en.slotName(26), 'Your mother’s father’s mother’s father');
});
