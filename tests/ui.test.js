// Run: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const vm = require('node:vm');

const Kinship = require('../site/js/kinship.js');
const LANG = { en: require('../site/js/lang/en.js'), it: require('../site/js/lang/it.js') };
const window = { LANG, ARCHIVE: { config: { language: 'it', rootPerson: 'me', branches: [] }, people: [], links: [], events: [], places: [], sources: [], artifacts: [], leads: [] } };
vm.runInNewContext(fs.readFileSync(require.resolve('../site/js/ui.js'), 'utf8'), { window, Kinship, document: {}, URL });
const { lifeDates } = window.UI;

test('a birth year worked out from an age is marked as approximate', () => {
  assert.equal(lifeDates({ living: false, birth: { date: '1931', about: true }, death: { date: '2009-04-17' } }), 'ca. 1931–2009');
});

test('a living person shows when they were born, and somebody who may be living shows nothing', () => {
  assert.equal(lifeDates({ living: true, birth: { date: '1964-02-05' } }), 'n. 1964');
  assert.equal(lifeDates({ living: true }), 'Vivente');
  assert.equal(lifeDates({ living: 'unknown', birth: { date: '1900' } }), '');
});

test('the card of a living person gives the whole birth date, in words', () => {
  const { bornOn } = window.UI;
  assert.equal(bornOn({ living: true, sex: 'F', birth: { date: '1964-02-05' } }), 'Vivente, nata il 5 febbraio 1964');
  assert.equal(bornOn({ living: true, sex: 'M', birth: { date: '1987-11-08' } }), 'Vivente, nato l’8 novembre 1987');
  assert.equal(bornOn({ living: true, sex: 'M', birth: { date: '1987' } }), 'Vivente, nato nel 1987');
  assert.equal(bornOn({ living: true, sex: 'M' }), 'Vivente');
  assert.equal(bornOn({ living: false, sex: 'M', birth: { date: '1900' }, death: { date: '1950' } }), '1900–1950');
});

test('dates, grades and empty places read in Italian', () => {
  const { UI: ui } = window;
  assert.equal(ui.date('1921-04-14'), '14 aprile 1921');
  assert.equal(ui.date('1925-11-01'), '1° novembre 1925');
  assert.equal(ui.date('1884-04'), 'aprile 1884');
  assert.equal(ui.grade('Proven'), '<span class="grade Proven">Provato</span>');
  assert.equal(ui.grade('Unresolved'), '<span class="grade Unresolved">Irrisolto</span>');
  assert.equal(ui.slotName(2), 'Tuo padre');
  assert.equal(ui.slotName(5), 'La madre di tuo padre');
  assert.equal(ui.slotName(26), 'Dal lato di tua madre: il padre della madre del padre');
});

test('a source line links to the exact record', () => {
  const url = 'https://archive.example/record/100001/';
  window.UI.sources.set('S1', { id: 'S1', title: 'Muster roll', reference: 'number 12', url });
  const line = window.UI.sourceLine('S1');
  assert.ok(line.includes(`href="${url}"`), line);
  assert.ok(line.includes('Muster roll') && line.includes('number 12'));
});

test('a source with no web address, or an unsafe one, is plain text', () => {
  window.UI.sources.set('S2', { id: 'S2', title: 'Told by the family' });
  window.UI.sources.set('S3', { id: 'S3', title: 'Odd', url: 'javascript:alert(1)' });
  assert.equal(window.UI.sourceLine('S2'), 'Told by the family');
  assert.equal(window.UI.sourceLine('S3'), 'Odd');
});

test('every record shown for a person has its exact link beside it, once', () => {
  const url = 'https://archive.example/record/100002/';
  window.UI.sources.set('S4', { id: 'S4', title: 'Luigi', url });
  const html = window.UI.recordLinks([{ id: 'A1', source: 'S4' }, { id: 'A2', source: 'S4' }, { id: 'A3', source: 'S2' }]);
  assert.equal(html.split(`href="${url}"`).length - 1, 1, html);
  assert.ok(!html.includes('Told by the family'), 'a source with no web address needs no link line');
});

test('a lead shows the documents behind it, and leads on to the parents suggested above it', () => {
  const { ui, A } = { ui: window.UI, A: window.ARCHIVE };
  A.artifacts.push({ id: 'A9', source: 'S9' }, { id: 'A10', source: 'S10' });
  const father = { id: 'L1', sources: ['S9'], candidate: { child: 'me', role: 'father', id: 'c-dad', name: 'Dad' } };
  const above = { id: 'L2', grade: 'Possible', sources: ['S10'], candidate: { child: 'c-dad', role: 'father', name: 'Grandad' } };
  const brother = { id: 'L3', sources: [] };
  A.leads.push(father, above, brother);
  assert.deepEqual([...ui.leadArtifacts(father)].map((a) => a.id), ['A9']);
  assert.deepEqual([...ui.leadsAbove('c-dad')].map((l) => l.id), ['L2']);
  assert.equal(ui.leadsAbove(undefined).length, 0, 'a lead with no candidate id has nothing above it');
});

test('suggested brothers and sisters come from possible leads only, each with its grade', () => {
  const { UI: ui, ARCHIVE: A } = window;
  A.leads.push(
    { id: 'L4', grade: 'Possible', siblings: { of: 'c-dad', people: [{ name: 'Carlo' }, { name: 'Dina' }] } },
    { id: 'L5', grade: 'Unresolved', siblings: { of: 'c-dad', people: [{ name: 'Nobody' }] } });
  assert.deepEqual([...ui.suggestedSiblings('c-dad')].map((s) => `${s.name} ${s.grade}`), ['Carlo Possible', 'Dina Possible']);
  assert.equal(ui.suggestedSiblings('me').length, 0);
  assert.equal(ui.suggestedSiblings(undefined).length, 0);
});

test('other names agree with the person: nota for a woman, noto for a man', () => {
  const { UI: ui } = window;
  assert.equal(ui.alsoKnown({ sex: 'F', aka: ['Dina', 'Lia'] }), 'nota anche come Dina, Lia');
  assert.equal(ui.alsoKnown({ sex: 'M', aka: ['Romolo Tarvelli'] }), 'noto anche come Romolo Tarvelli');
  assert.equal(ui.alsoKnown({ sex: 'F' }), '');
});

test('the name used in the family comes first: detta for a woman, detto for a man', () => {
  const { UI: ui } = window;
  assert.equal(ui.alsoKnown({ sex: 'F', nickname: 'Nina' }), 'detta Nina');
  assert.equal(ui.alsoKnown({ sex: 'M', nickname: 'Gigi', aka: ['Giovanni'] }), 'detto Gigi, noto anche come Giovanni');
});

/* A small archive of its own, with the pages that need no browser to be written. */
function open(archive) {
  const w = { LANG, ARCHIVE: { config: { language: 'it', rootPerson: 'me', branches: [{ ahnentafel: 6, name: 'Tarvelli', color: 'sage' }, { ahnentafel: 7, name: 'Ombrani', color: 'rose' }] }, events: [], places: [],
    sources: [], artifacts: [], leads: [], research: { rounds: [] }, ...archive } };
  const context = vm.createContext({ window: w, Kinship, document: {}, URL });
  ['ui', 'questions'].forEach((f) => vm.runInContext(fs.readFileSync(require.resolve(`../site/js/${f}.js`), 'utf8'), context));
  return w;
}
const who = (id, given, sex) => ({ id, given, surname: 'Tarvelli', sex, living: false });
const family = {
  people: [who('me', 'Ada', 'F'), who('mum', 'Bianca', 'F'), who('nardo', 'Nardo', 'M')],
  links: [{ child: 'me', parent: 'mum', role: 'mother', grade: 'Proven', reason: 'r', sources: [] },
    { child: 'mum', parent: 'nardo', role: 'father', grade: 'Probable', reason: 'Lo dice Bianca.', sources: [] }],
  leads: [
    { id: 'L1', grade: 'Possible', claim: 'c1', caution: 'x', toSettle: 'Il battesimo di Nardo', people: ['nardo'], candidate: { id: 'c-dad', child: 'nardo', role: 'father', name: 'Carlo Tarvelli', years: '1851–1903' } },
    { id: 'L2', grade: 'Possible', claim: 'c2', caution: 'x', toSettle: 'Il battesimo di Carlo', people: ['nardo'], candidate: { child: 'c-dad', role: 'father', name: 'Dino Tarvelli' } },
    { id: 'L3', grade: 'Unresolved', claim: 'Nardo veniva da fuori', caution: 'x', toSettle: 'Lo stato di famiglia', people: ['nardo'] },
    { id: 'L4', grade: 'Disproven', claim: 'Nardo era un altro', caution: 'x', toSettle: 'x', people: ['nardo'] }],
};
const plain = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('the chain names the weakest step and the document that would settle it', () => {
  const { UI: ui } = open(family);
  const html = ui.chain(ui.placeOf('L1'));
  assert.match(plain(html), /Anello più debole: da Nardo Tarvelli a Carlo Tarvelli Possibile/);
  assert.match(plain(html), /Lo deciderebbe: Il battesimo di Nardo/);
  assert.ok(html.includes('data-person="mum"') && html.includes('data-lead="L1"'), 'every step opens its own panel');
});

test('when the weakest step is already in the tree, the chain says what it rests on', () => {
  const { UI: ui } = open(family);
  assert.match(plain(ui.chain(ui.placeOf('nardo'))), /da Bianca Tarvelli a Nardo Tarvelli Probabile.*Su che cosa si basa: Lo dice Bianca\./);
});

test('a chain proven all the way says so, and parents or relatives off the line get none', () => {
  const proven = open({ ...family, links: family.links.map((l) => ({ ...l, grade: 'Proven' })) }).UI;
  assert.match(plain(proven.chain(proven.placeOf('nardo'))), /Nessun anello debole/);
  assert.equal(proven.chain(proven.placeOf('mum')), '');
  assert.equal(proven.chain(proven.placeOf('nobody')), '');
});

test('the open questions page asks the nearest question first and keeps the further ones for later', () => {
  const view = { innerHTML: '' };
  open(family).Views.questions(view);
  const text = plain(view.innerHTML);
  assert.match(text, /Domande aperte.*Tarvelli.*Chi era il padre di Nardo Tarvelli\?.*Il battesimo di Nardo.*Più indietro.*Chi era il padre di Carlo Tarvelli\?.*Il battesimo di Carlo/);
  assert.match(text, /Nardo veniva da fuori.*Lo stato di famiglia/, 'other ideas to check are listed too');
  assert.ok(!text.includes('Nardo era un altro'), 'a disproven idea is not a question');
});

test('a known person with something missing is asked about by name, without the marks used for doubt', () => {
  const view = { innerHTML: '' };
  open({ ...family, leads: [], people: [...family.people.slice(0, 2), { ...who('nardo', 'Ines', 'F'), surname: 'Boschetta (?)' }],
    links: [family.links[0], { ...family.links[1], role: 'mother' }], research: { rounds: [{ openSlots: [{ number: 7, record: 'Il cognome' }] }] } })
    .Views.questions(view);
  assert.match(plain(view.innerHTML), /Chi era Ines, la madre di Bianca Tarvelli\?/);
});

test('both parents missing make one question, with one document when it is the same', () => {
  const view = { innerHTML: '' };
  open({ ...family, leads: [], research: { rounds: [{ openSlots: [{ number: 12, record: 'Atto di nascita' }, { number: 13, record: 'Atto di nascita' }] }] } })
    .Views.questions(view);
  const text = plain(view.innerHTML);
  assert.match(text, /Chi erano i genitori di Nardo Tarvelli\?/);
  assert.equal(text.split('Atto di nascita').length - 1, 1);
});

test('relatives with the same name are told apart by their years', () => {
  const siblings = { ...family, people: [...family.people, { ...who('first', 'Piero', 'M'), birth: { date: '1948-03-09' }, death: { date: '1948-03-09' } },
    { ...who('second', 'Piero', 'M'), living: true, birth: { date: '1953-06-21' } }],
    links: [...family.links, ...['first', 'second'].map((child) => ({ child, parent: 'nardo', role: 'father', grade: 'Probable', reason: 'r', sources: [] }))] };
  const { UI: ui } = open(siblings);
  assert.equal(ui.relation('first'), 'Zio, 1948–1948');
  assert.equal(ui.relation('second'), 'Zio, n. 1953');
});
