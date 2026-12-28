// Run: node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const Kinship = require('../site/js/kinship.js');
const it = require('../site/js/lang/it.js').kin;
const kinship = (data, root) => Kinship.kinship(data, root, it); // the wording is tested in Italian here, in English in language.test.js

const M = 'M', F = 'F';
const person = (id, sex) => ({ id, sex, given: id, surname: 'T' });
const link = (child, parent, role) => ({ child, parent, role });

// me -> dad -> paternal grandfather -> ... ten generations up the paternal line
const people = [person('me', M), person('dad', M), person('mum', F), person('sis', F),
  person('mgf', M), person('mgm', F), person('aunt', F), person('cousin', M), person('gu', M),
  person('pgf', M)];
const links = [
  link('me', 'dad', 'father'), link('me', 'mum', 'mother'),
  link('sis', 'dad', 'father'), link('sis', 'mum', 'mother'),
  link('mum', 'mgf', 'father'), link('mum', 'mgm', 'mother'),
  link('aunt', 'mgf', 'father'), link('cousin', 'aunt', 'mother'),
  link('dad', 'pgf', 'father'),
];
let child = 'pgf';
for (let gen = 3; gen <= 10; gen++) {
  people.push(person('g' + gen, M));
  links.push(link(child, 'g' + gen, 'father'));
  child = 'g' + gen;
}
people.push(person('ggm', F), person('ggf', M));
links.push(link('mgf', 'ggf', 'father'), link('mgf', 'ggm', 'mother'), link('gu', 'ggf', 'father'));

const k = kinship({ people, links }, 'me');

test('direct ancestors are named by generation and side', () => {
  assert.equal(k.label('me'), 'Tu');
  assert.equal(k.label('dad'), 'Padre');
  assert.equal(k.label('mgm'), 'Nonna materna');
  assert.equal(k.label('pgf'), 'Nonno paterno');
  assert.equal(k.label('g3'), 'Bisnonno');
  assert.equal(k.label('g4'), 'Trisnonno');
  assert.equal(k.label('g5'), 'Quadrisnonno');
  assert.equal(k.label('g10'), 'Antenato di 10 generazioni fa');
});

test('relatives off the direct line are named too', () => {
  assert.equal(k.label('sis'), 'Sorella');
  assert.equal(k.label('aunt'), 'Zia');
  assert.equal(k.label('cousin'), 'Cugino');
  assert.equal(k.label('gu'), 'Prozio');
});

test('relatives further off are named through the ancestor they belong to', () => {
  const far = kinship({
    people: [...people, person('ggu', M), person('gcousin', F), person('nephew', M), person('kid', F),
      person('second', M), person('cousinkid', F)],
    links: [...links, link('ggu', 'g4', 'father'), link('gcousin', 'gu', 'father'), link('nephew', 'sis', 'mother'),
      link('kid', 'me', 'father'), link('second', 'gcousin', 'mother'), link('cousinkid', 'cousin', 'father')],
  }, 'me');
  assert.equal(far.label('ggu'), 'Fratello di un bisnonno');
  assert.equal(far.label('gcousin'), 'Cugina di tua madre');
  assert.equal(far.label('second'), 'Cugino di secondo grado');
  assert.equal(far.label('cousinkid'), 'Figlia di un cugino o di una cugina');
  assert.equal(far.label('nephew'), 'Nipote');
  assert.equal(far.label('kid'), 'Figlia');
});

test('ahnentafel numbers place each ancestor in the fan', () => {
  assert.equal(k.number('me'), 1);
  assert.equal(k.number('dad'), 2);
  assert.equal(k.number('mgm'), 7);
  assert.equal(k.number('sis'), null);
});

test('each person belongs to the branch of a grandparent', () => {
  assert.deepEqual(k.branches('pgf'), [4]);
  assert.deepEqual(k.branches('mgm'), [7]);
  assert.deepEqual(k.branches('dad'), [4, 5]);
  assert.deepEqual(k.branches('me'), [4, 5, 6, 7]);
  assert.deepEqual(k.branches('cousin'), [6]);
});

test('someone with no recorded link is just a relative in the archive', () => {
  const lone = kinship({ people: [person('me', M), person('x', F)], links: [] }, 'me');
  assert.equal(lone.label('x'), 'Nell\'archivio');
  assert.deepEqual(lone.branches('x'), []);
});

test('when no record says man or woman, the label does not guess', () => {
  const who = (id) => ({ id, given: id, surname: '' });
  const n = kinship({
    people: [person('me', M), person('dad', M), person('gm', F), who('x'), who('y'), who('z')],
    links: [link('me', 'dad', 'father'), link('dad', 'gm', 'mother'), link('x', 'gm', 'mother'),
      link('y', 'dad', 'father'), link('z', 'x', 'mother')],
  }, 'me');
  assert.equal(n.label('x'), 'Zio o zia');
  assert.equal(n.label('y'), 'Fratello o sorella');
  assert.equal(n.label('z'), 'Cugino o cugina');
});

test('unproven ancestors stack up from the last person in the tree', () => {
  const small = kinship({ people: [person('me', M), person('dad', M)], links: [link('me', 'dad', 'father')] }, 'me');
  const slots = small.leadSlots([
    { id: 'above', grade: 'Possible', candidate: { child: 'old', role: 'mother' } },
    { id: 'first', grade: 'Possible', candidate: { id: 'old', child: 'dad', role: 'father' } },
    { id: 'unresolved', grade: 'Unresolved', candidate: { child: 'dad', role: 'mother' } },
    { id: 'taken', grade: 'Possible', candidate: { child: 'me', role: 'father' } },
  ]);
  assert.deepEqual([...slots].map(([n, l]) => [n, l.id]), [[4, 'first'], [9, 'above']]);
});

test('the longest line is listed couple by couple, however far back it goes', () => {
  const small = kinship({ people: [person('me', M), person('dad', M), person('mum', F)],
    links: [link('me', 'dad', 'father'), link('me', 'mum', 'mother')] }, 'me');
  const leads = [];
  let child = 'mum';
  for (let i = 0; i < 12; i++) {
    leads.push({ id: 'up' + i, grade: 'Possible', candidate: { id: 'c' + i, child, role: 'father' } });
    child = 'c' + i;
  }
  const rows = small.longestLine(small.leadSlots(leads));
  assert.equal(rows.length, 13); // parents, then one couple per step
  assert.deepEqual(rows[0], { couple: [2, 3], through: 3 });
  assert.deepEqual(rows[1], { couple: [6, 7], through: 6 });
  assert.deepEqual(rows[12].couple, [12288, 12289]);
});

test('the deep fan gives its angle to the branches that have somebody in them', () => {
  const small = kinship({ people: [person('me', M), person('dad', M), person('mum', F)],
    links: [link('me', 'dad', 'father'), link('me', 'mum', 'mother')] }, 'me');
  const leads = [];
  let child = 'mum';
  for (let i = 0; i < 12; i++) {
    leads.push({ id: 'up' + i, grade: 'Possible', candidate: { id: 'c' + i, child, role: 'father' } });
    child = 'c' + i;
  }
  const spans = small.fanSpans(small.leadSlots(leads));
  const width = (n) => spans.get(n)[1] - spans.get(n)[0];
  assert.deepEqual(spans.get(1), [0, 1]);
  assert.ok(width(3) > width(2), 'the side with a long line is wider');
  assert.ok(width(12288) > 0.02, 'the 14th generation stays wide enough to see');
  assert.ok(spans.has(12289), 'the unknown partner keeps a place');
  assert.ok(!spans.has(4) && !spans.has(5), 'nothing is drawn above someone with no known parents');
  assert.equal(spans.get(2)[1], spans.get(3)[0]);
  assert.ok(width(2) >= 0.25, 'a parent with little known is not squeezed to a sliver');
});

test('brothers and sisters are those who share a parent', () => {
  assert.deepEqual(k.siblings('me'), ['sis']);
  assert.deepEqual(k.siblings('mgf'), ['gu'], 'one shared parent is enough');
  assert.deepEqual(k.siblings('g10'), []);
});

/* me -> mum (Proven) -> granddad (Probable) -> two suggested generations above him */
const graded = (child, parent, role, grade) => ({ ...link(child, parent, role), grade });
const suggested = (id, name, child, role, more) => ({ id, grade: 'Possible', candidate: { id: name, child, role, name }, ...more });
const line = kinship({
  people: [person('me', M), person('mum', F), person('granddad', M), person('gran', F), person('aunt', F)],
  links: [graded('me', 'mum', 'mother', 'Proven'), graded('mum', 'granddad', 'father', 'Probable'),
    graded('mum', 'gran', 'mother', 'Proven'), graded('aunt', 'gran', 'mother', 'Proven')],
}, 'me');
const lineSlots = line.leadSlots([suggested('L1', 'old', 'granddad', 'father'), suggested('L2', 'older', 'old', 'father', { toSettle: 'x settles it' })]);

test('the chain to an ancestor goes one step at a time from you, each step with its own grade', () => {
  assert.deepEqual(line.chain(12, lineSlots).steps.map((s) => [s.n, s.id, s.lead?.id, s.grade]), [
    [1, 'me', undefined, undefined], [3, 'mum', undefined, 'Proven'],
    [6, 'granddad', undefined, 'Probable'], [12, null, 'L1', 'Possible']]);
});

test('the weakest step is the least certain one, and the nearest to you when several are equal', () => {
  assert.equal(line.chain(24, lineSlots).weakest.n, 12, 'everything above depends on the first unproven step');
  assert.equal(line.chain(6, lineSlots).weakest.n, 6);
});

test('a chain that is proven from end to end has no weak step', () => {
  assert.equal(line.chain(7, lineSlots).weakest, null);
});

test('who their own parents are is known first-hand to the living, so that step is never the weak one', () => {
  const alive = (id, sex) => ({ ...person(id, sex), living: true });
  const known = kinship({ people: [alive('me', M), alive('dad', M), person('grandad', M), person('great', M)],
    links: [graded('me', 'dad', 'father', 'Probable'), graded('dad', 'grandad', 'father', 'Probable'), graded('grandad', 'great', 'father', 'Probable')] }, 'me');
  assert.equal(known.chain(8, new Map()).weakest.n, 8);
  assert.equal(known.chain(4, new Map()).weakest, null);
});

test('there is no chain to an empty place or to someone off the direct line', () => {
  assert.equal(line.chain(13, lineSlots), null);
  assert.equal(line.chain(line.number('aunt'), lineSlots), null);
});

test('open questions go by the person whose parents are missing, nearest first', () => {
  const found = line.openPlaces(lineSlots, [{ number: 12, record: 'baptism of granddad' }, { number: 13, record: 'baptism of granddad' },
    { number: 14, record: 'baptism of gran' }, { number: 48, record: 'baptism of older' }]);
  assert.deepEqual(found.map((q) => [q.n, q.now, q.parents.map((p) => [p.n, p.record, p.lead?.id])]), [
    [6, true, [[12, 'baptism of granddad', 'L1'], [13, 'baptism of granddad', undefined]]],
    [7, true, [[14, 'baptism of gran', undefined]]],
    [12, false, [[24, 'x settles it', 'L2']]],
    [24, false, [[48, 'baptism of older', undefined]]],
  ], 'a suggested parent with no record listed uses the one its own lead asks for');
});

test('someone in the tree can be an open question too, and the same record is not asked for twice', () => {
  const [q, ...rest] = line.openPlaces(new Map(), [{ number: 7, record: 'her surname' },
    { number: 14, record: 'her surname' }, { number: 15, record: 'something else' }]);
  assert.deepEqual([q.n, q.record, q.parents.map((p) => p.n)], [7, 'her surname', [15]]);
  assert.equal(rest.length, 0);
});

test('a place in the tree is as sure as the link that puts it there', () => {
  const link = (child, parent, role, grade) => ({ child, parent, role, grade, reason: 'r', sources: [] });
  const k = kinship({ people: ['me', 'dad', 'mum', 'uncle', 'gran', 'grandpa'].map((id) => ({ id })), links: [
    link('me', 'dad', 'father', 'Proven'), link('me', 'mum', 'mother', 'Probable'),
    link('dad', 'gran', 'mother', 'Proven'), link('dad', 'grandpa', 'father', 'Probable'),
    link('uncle', 'gran', 'mother', 'Proven'), link('uncle', 'grandpa', 'father', 'Probable')] }, 'me');
  assert.equal(k.grade('dad'), 'Proven', 'the father of the root, whatever is known of his own parents');
  assert.equal(k.grade('mum'), 'Probable');
  assert.equal(k.grade('uncle'), 'Probable', 'the weaker of the links to the parents');
  assert.equal(k.grade('me'), undefined, 'nothing to prove');
});

test('children are grouped by their other parent', () => {
  const child = (id, father, mother) => [link(id, father, 'father'), ...(mother ? [link(id, mother, 'mother')] : [])];
  const k = kinship({ people: [person('me', M)], links: [...child('a', 'uncle', 'rose'), ...child('b', 'uncle', 'ann'), ...child('c', 'uncle', 'rose'), ...child('d', 'uncle')] }, 'me');
  assert.deepEqual(k.families('uncle'), [{ mate: 'rose', kids: ['a', 'c'] }, { mate: 'ann', kids: ['b'] }, { mate: null, kids: ['d'] }]);
  assert.deepEqual(k.families('a'), []);
});

test('somebody who married in is named by their children', () => {
  const k = kinship({ people: [...people, person('uncle', M), { ...person('c1'), given: 'Anna' }, { ...person('c2'), given: 'Ugo' }, { ...person('c3'), given: 'Eva' }, person('lisa'), person('stranger')],
    links: [...links, link('uncle', 'mgf', 'father'), ...['c1', 'c2', 'c3'].flatMap((c) => [link(c, 'uncle', 'father'), link(c, 'lisa', 'mother')])] }, 'me');
  assert.equal(k.label('lisa'), 'Madre di Anna, Ugo e Eva');
  assert.equal(k.label('c1'), 'Cugino o cugina');
  assert.equal(k.label('stranger'), "Nell'archivio");
});

test('the place where somebody is drawn: their own, or that of the ancestor they hang from', () => {
  const k = kinship({ people: [...people, person('husband', M)], links: [...links, link('cousin', 'husband', 'father')] }, 'me');
  assert.equal(k.place('mum'), 3);
  assert.equal(k.place('sis'), 1);
  assert.equal(k.place('aunt'), 3);
  assert.equal(k.place('cousin'), 3, 'beside the aunt');
  assert.equal(k.place('husband'), 3, 'with the children');
  assert.equal(k.place('nobody'), null);
});
