import test from 'node:test';
import assert from 'node:assert/strict';
import { circle, viewFor, isLiving } from '../src/living.js';
import { archive } from './helpers.js';

const person = (id, given, surname, living, extra = {}) => ({ id, given, surname, living, ...extra });
const link = (child, parent, role = 'father') => ({ child, parent, role, grade: 'Proven', reason: `${child} child`, sources: ['D1'] });
const data = {
  config: { rootPerson: 'me', language: 'en' },
  people: [
    person('me', 'Otis', 'Ferri', true, { birth: { date: '1980-01-01' } }),
    person('partner', 'Lia', '', true), person('child', 'Ugo', 'Ferri', true),
    person('father', 'Primo', 'Ferri', true), person('mother', 'Alba', 'Verdi', false, { death: { date: '2000' } }),
    person('sister', 'Nives', 'Ferri', true), person('half-brother', 'Oreste', 'Ferri', true),
    person('grandfather-alive', 'Santo', 'Ferri', true), person('uncle', 'Dino', 'Ferri', true), person('cousin', 'Rita', 'Ferri', true, { aka: ['Ritina'], nickname: 'Bubbles' }),
    person('grandchild', 'Leo', 'Ferri', true), person('childs-wife', 'Eva', '', true), person('unsure', 'Iole', 'Neri', 'unknown'),
    person('old', 'Dino', 'Ferri', false, { death: { date: '1890' }, story: 'Dino Ferri had one son. Rita tells it.' }),
    person('old2', 'Bruno', 'Neri', false),
  ],
  links: [
    link('me', 'father'), link('me', 'mother', 'mother'), link('sister', 'father'), link('sister', 'mother', 'mother'), link('half-brother', 'father'),
    link('father', 'grandfather-alive'), link('uncle', 'grandfather-alive'), link('cousin', 'uncle'), link('child', 'me'), link('child', 'partner', 'mother'),
    link('grandchild', 'child'), link('grandchild', 'childs-wife', 'mother'), link('grandfather-alive', 'old'), link('unsure', 'old2'),
  ],
  events: [{ id: 'E1', type: 'context', title: 'Party', text: 'Rita’s aunt and Dino Ferri were there.', people: ['old', 'cousin'], sources: ['D1'], artifacts: [] }],
  places: [], leads: [{ id: 'L1', claim: 'Dino Ferri was a brother of Bruno Neri. Ritina thinks so.', caution: 'c', toSettle: 't', grade: 'Possible', people: ['old', 'cousin'], sources: [] }],
  sources: [
    { id: 'S1', type: 'statement', title: 'Story', quote: 'Rita had two children with Eva.', note: 'n' },
    { id: 'S2', type: 'statement', title: 'Another story', quote: 'Bruno Neri was a smith.', note: '' },
    { id: 'D1', type: 'gazette', title: 'Gazette 1990', quote: 'Rita of Santo, born Bianchi; Ferri Rita', note: 'Read by Rita.', url: 'https://x.example/notices/rita-ferri-123' },
    { id: 'N1', type: 'notice', title: 'Death notice', quote: 'Announced by Rita, Eva and his wife. St Leo, Rita Bianchi.', note: '' },
  ],
  artifacts: [{ id: 'A1', source: 'D1', title: 'Photo', summary: 'Found by BUBBLES', transcription: 'Rita of the late Dino Ferri', facts: [], people: ['old'], file: 'media/x.jpg' }],
  summary: { sections: [{ id: 's', title: 'T', blocks: [{ type: 'p', text: 'Rita and Bruno Neri.' }] }] },
  research: { rounds: [] },
};
const nobody = { personId: null, all: false };
const by = (list, id) => list.find((x) => x.id === id);

test('the circle: oneself, partner, parents, children, brothers and sisters, also through one parent only', () => {
  assert.deepEqual([...circle(data, 'me')].sort(), ['child', 'father', 'half-brother', 'me', 'mother', 'partner', 'sister']);
  assert.equal(circle(data, null).size, 0);
  assert.equal(circle(data, 'does-not-exist').size, 0);
});

test('whoever may be alive counts as alive', () => {
  assert.equal(isLiving(by(data.people, 'unsure')), true);
  assert.equal(isLiving({ id: 'x' }), true);
});

test('outside the circle, cards, links and names in the texts disappear', () => {
  const view = viewFor(data, nobody).data;
  const out = JSON.stringify(view);
  for (const id of ['cousin', 'partner', 'childs-wife', 'grandfather-alive']) assert.ok(!out.includes(`"${id}"`), id);
  assert.ok(!/ritina|bubbles/i.test(out));
  assert.equal(view.people.every((p) => p.living === false), true);
  assert.equal(by(view.events, 'E1').text, 'a living person’s aunt and Dino Ferri were there.');
  assert.equal(by(view.leads, 'L1').claim, 'Dino Ferri was a brother of Bruno Neri. a living person thinks so.');
  assert.equal(by(view.people, 'old').story, 'Dino Ferri had one son. a living person tells it.');
  assert.equal(view.summary.sections[0].blocks[0].text, 'a living person and Bruno Neri.');
});

test('in an Italian archive the words are Italian', () => {
  const view = viewFor({ ...data, config: { language: 'it' } }, nobody).data;
  assert.equal(view.summary.sections[0].blocks[0].text, 'una persona vivente and Bruno Neri.');
});

test('a family story that names somebody hidden is taken out whole, the others stay', () => {
  const { sources } = viewFor(data, nobody).data;
  const s1 = by(sources, 'S1');
  assert.ok(!/children|Eva|Rita/.test(s1.quote + s1.note));
  assert.equal(by(sources, 'S2').quote, 'Bruno Neri was a smith.');
});

test('in historical records a first name alone stays, a full name does not, and links with the name go', () => {
  const { sources, artifacts } = viewFor(data, nobody).data;
  const d = by(sources, 'D1');
  assert.equal(d.quote, 'Rita of Santo, born Bianchi; a living person');
  assert.equal(d.note, 'Read by a living person.'); // the note is ours
  assert.equal(d.url, undefined);
  assert.equal(artifacts[0].transcription, 'Rita of the late Dino Ferri');
});

test('in recent notices the first name alone is hidden too, but not saints or somebody with another surname', () => {
  const n = by(viewFor(data, nobody).data.sources, 'N1');
  assert.equal(n.quote, 'Announced by a living person, a living person and his wife. St Leo, Rita Bianchi.');
});

test('in records a hundred years old nobody is hidden, in recent ones that cite an old year somebody is', () => {
  const now = new Date().getFullYear();
  const old = { id: 'X-0', type: 'parish record', title: `Baptisms ${now - 101}`, quote: 'Rita Ferri, godmother' };
  const copy = { ...data, sources: [...data.sources, old,
    { id: 'X-1', type: 'book', title: 'The Ferris since 1851', quote: 'In 1998 Rita Ferri lived here.' },
    { id: 'X-2', type: 'website', title: 'The Ferris in 1851', quote: 'Descendant: Rita Ferri.' }] };
  const { sources } = viewFor(copy, nobody).data;
  assert.equal(by(sources, 'X-0').quote, old.quote);
  for (const id of ['X-1', 'X-2']) assert.match(by(sources, id).quote, /a living person/);
});

test('those in the circle are seen, with name and date only', () => {
  const view = viewFor(data, { personId: 'me', all: false }).data;
  assert.deepEqual(view.people.filter(isLiving).map((p) => p.id).sort(), ['child', 'father', 'half-brother', 'me', 'partner', 'sister']);
  assert.deepEqual(by(view.people, 'me').birth, { date: '1980-01-01' });
  const dirty = { ...data, people: data.people.map((p) => (p.id === 'me' ? { ...p, birth: { date: '1980', place: 'Secret' }, story: 'Secret', photo: 'x' } : p)) };
  assert.ok(!JSON.stringify(viewFor(dirty, { personId: 'me', all: true }).data).includes('Secret'));
});

test('an everyday word is not a name, and whoever has an old date is not a living person', () => {
  const people = [person('w', 'Will', 'Ferri', true), person('e', 'Ellen', '', true)];
  const lead = { id: 'L', claim: 'It will do. Will says so. George and Ellen, 1631. Ellen in 1873, not Ellen in 1990.', caution: '', toSettle: '', grade: 'Possible', people: [], sources: [] };
  const view = viewFor({ ...data, people, links: [], events: [], sources: [], artifacts: [], leads: [lead] }, nobody);
  assert.equal(view.data.leads[0].claim, 'It will do. a living person says so. George and Ellen, 1631. Ellen in 1873, not a living person in 1990.');
  assert.equal(view.cleanQuestion('will you tell me? And Will? And will ferri?'), 'will you tell me? And a living person? And a living person?');
});

test('the administrator sees everybody', () => {
  const view = viewFor(data, { personId: null, all: true });
  assert.equal(view.data.people.length, data.people.length);
  assert.equal(view.data.sources[0].quote, data.sources[0].quote);
  assert.equal(view.cleanQuestion('When was Rita Ferri born?'), 'When was Rita Ferri born?');
});

test('the names of hidden people are taken out of the question', () => {
  const { cleanQuestion } = viewFor(data, { personId: 'me', all: false });
  assert.equal(cleanQuestion('When was RITA FERRI born?'), 'When was a living person born?');
  assert.equal(cleanQuestion('and Ferri Rita? and ritina?'), 'and a living person? and a living person?');
  assert.equal(cleanQuestion('when was rita born?'), 'when was a living person born?');
  assert.equal(cleanQuestion('who is Nives?'), 'who is Nives?');
});

test('somebody who died and has the name of a living person can still be looked up', () => {
  const view = viewFor(data, nobody);
  assert.equal(view.cleanQuestion('Who was Dino Ferri? And Dino?'), 'Who was Dino Ferri? And Dino?');
  assert.ok(by(view.data.people, 'old'));
});

/* On a whole archive, with a check written separately. */
test('the whole example: nobody finds a living person outside their circle', () => {
  const living = archive.people.filter((p) => p.living !== false);
  assert.ok(living.length >= 7);
  for (const who of [null, ...living.map((p) => p.id)]) {
    const allowed = circle(archive, who);
    const everything = JSON.stringify(viewFor(archive, { personId: who, all: false }).data);
    for (const p of living) {
      if (allowed.has(p.id)) continue;
      assert.ok(!everything.includes(`"${p.id}"`), `${who} receives ${p.id}`);
      const hit = everything.match(new RegExp(`(?<!\\p{L})${p.given}(?!\\p{L})`, 'u'));
      assert.ok(!hit, `${who}: ${p.given} in …${hit && everything.slice(Math.max(0, hit.index - 60), hit.index + 40)}…`);
    }
  }
});
