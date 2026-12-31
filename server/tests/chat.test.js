import test from 'node:test';
import assert from 'node:assert/strict';
import Anthropic from '@anthropic-ai/sdk';
import { openDb } from '../src/db.js';
import { Settings } from '../src/settings.js';
import { Budget, LimitReached } from '../src/budget.js';
import { Knowledge } from '../src/knowledge.js';
import { Chat, claude, Busy, Refused, Stopped, Unavailable } from '../src/chat.js';
import { archive, inItalian } from './helpers.js';

const knowledge = new Knowledge(archive);
const usage = { input_tokens: 1000, output_tokens: 100 };
const say = (text, stop_reason = 'end_turn') => ({ content: [{ type: 'text', text }], stop_reason, usage });
const use = (name, input, id = 't1') => ({ content: [{ type: 'thinking', thinking: '', signature: 'signed' }, { type: 'tool_use', id, name, input }], stop_reason: 'tool_use', usage });

const long = new Knowledge({ ...archive, summary: { title: 'T', sections: [{ id: 'long', title: 'Long', blocks: [{ type: 'p', text: 'wood and slate '.repeat(1200) }] }] } });

function setup(replies, { user = {}, limits, knows = knowledge } = {}) {
  const db = openDb(':memory:');
  db.prepare("INSERT INTO users (id, email, status, created_at) VALUES (1, 'a@x.example', 'approved', 0)").run();
  const settings = new Settings(db);
  if (limits) settings.set(limits);
  const budget = new Budget(db, { settings });
  const requests = [];
  const queue = [...replies];
  const client = { messages: { stream(request) {
    requests.push(structuredClone(request));
    const reply = queue.shift();
    return { finalMessage: async () => { if (reply instanceof Error) throw reply; return typeof reply === 'function' ? reply() : reply; } };
  } } };
  const chat = new Chat({ client, knowledge: knows, budget, settings });
  const who = { id: 1, admin: false, personId: null, limitMicro: null, ...user };
  const ask = (question, more = {}) => chat.ask({ user: who, question, history: [], stillAllowed: () => true, ...more });
  const rows = () => db.prepare('SELECT * FROM usage').all();
  return { ask, requests, rows, budget };
}

test('it answers using the archive’s tools', async () => {
  const { ask, requests, rows } = setup([use('card', { id: 'vito-selvani' }), say('He was [Vito](card:person/vito-selvani).')]);
  const steps = [];
  const r = await ask('Who was Vito?', { onStep: (s) => steps.push(s) });
  assert.deepEqual(r, { text: 'He was [Vito](card:person/vito-selvani).' });
  assert.deepEqual(requests[0].tools.map((t) => t.name), ['search', 'card', 'kinship', 'document']);
  assert.equal(requests[0].model, 'claude-haiku-5-5');
  const result = requests[1].messages.at(-1).content[0];
  assert.equal(result.tool_use_id, 't1');
  assert.match(result.content, /slate yard/);
  assert.equal(requests[1].messages.at(-2).content[0].signature, 'signed'); // the thinking goes back as it was
  assert.deepEqual(steps, ['Reading a card']);
  assert.deepEqual(rows().map((x) => x.cost_micro), [150, 150]);
});

test('a wrong or unknown tool comes back as an error and does not stop everything', async () => {
  const { ask, requests } = setup([use('card', { id: 5 }), use('web', { url: 'x' }), use('card', { id: 'nothing' }), say('ok')]);
  await ask('?');
  assert.equal(requests[1].messages.at(-1).content[0].is_error, true);
  assert.equal(requests[2].messages.at(-1).content[0].is_error, true);
  assert.match(requests[3].messages.at(-1).content[0].content, /not in the archive/);
});

test('five calls at most; in the last it must answer', async () => {
  const more = () => use('search', { text: 'Borgoselva' });
  const { ask, requests } = setup([more(), more(), more(), more(), say('here')]);
  assert.equal((await ask('?')).text, 'here');
  assert.equal(requests.length, 5);
  assert.deepEqual(requests[4].tool_choice, { type: 'none' });
  assert.deepEqual(requests[4].tools, requests[0].tools); // changing them would throw the cache away
  const stubborn = setup([more(), more(), more(), more(), more()]);
  await assert.rejects(stubborn.ask('?'), Unavailable);
});

test('links to cards that do not exist or may not be seen become text', async () => {
  const living = archive.people.find((p) => p.living !== false && p.surname);
  const { ask } = setup([say(`[A](card:person/${living.id}) [B](card:person/nobody) [C](https://bad.example) [D](javascript:alert(1)) [E](card:lead/L004)`)]);
  assert.equal((await ask('?')).text, 'A B C D [E](card:lead/L004)');
});

test('question and history reach Claude without the living who are left out', async () => {
  const p = archive.people.find((x) => x.id === archive.config.rootPerson);
  const name = `${p.given} ${p.surname}`;
  const history = [{ role: 'user', text: `And ${name}?` }, { role: 'assistant', text: `${name}, I do not know` }];
  const { ask, requests } = setup([say('no')]);
  await ask(`When was ${name} born?`, { history });
  assert.ok(!JSON.stringify(requests[0]).includes(name));
  assert.equal(requests[0].messages.length, 3);
  const mine = setup([say('yes')], { user: { personId: p.id } });
  await mine.ask(`When was ${name} born?`);
  assert.ok(JSON.stringify(mine.requests[0]).includes(name));
});

test('instructions and overview are the same for all, the circle comes after', async () => {
  const a = setup([say('x')]), b = setup([say('x')], { user: { personId: archive.config.rootPerson } });
  await a.ask('?'); await b.ask('?');
  assert.deepEqual(a.requests[0].system[0], b.requests[0].system[0]);
  assert.deepEqual(a.requests[0].system[0].cache_control, { type: 'ephemeral' });
  assert.notDeepEqual(a.requests[0].system[1], b.requests[0].system[1]);
});

test('only the last six exchanges are sent, and older history goes if it is too long', async () => {
  const history = Array.from({ length: 20 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: `m${i}` }));
  const a = setup([say('x')]);
  await a.ask('now', { history });
  assert.deepEqual(a.requests[0].messages.map((m) => m.content).slice(0, 2), ['m8', 'm9']);
  const b = setup([say('x')]);
  await b.ask('now', { history: [{ role: 'user', text: 'a'.repeat(100_000) }, { role: 'assistant', text: 'b'.repeat(100_000) }, { role: 'user', text: 'short' }, { role: 'assistant', text: 'yes' }] });
  assert.deepEqual(b.requests[0].messages.map((m) => m.content), ['short', 'yes', 'now']);
});

test('a malformed history or question is refused', async () => {
  const { ask, requests } = setup([say('x')]);
  for (const history of ['x', [{ role: 'system', text: 'a' }], [{ role: 'user', text: 5 }], [{ role: 'assistant', text: 'a' }, { role: 'user', text: 'b' }]]) await assert.rejects(ask('?', { history }), /Not a valid/);
  await assert.rejects(ask('a'.repeat(2001)), /Not a valid/);
  await assert.rejects(ask('  '), /Not a valid/);
  assert.equal(requests.length, 0);
});

test('with nothing left the call does not start', async () => {
  const { ask, requests } = setup([say('x')], { limits: { userLimit: 10 } });
  await assert.rejects(ask('?'), (e) => e instanceof LimitReached && e.scope === 'user');
  assert.equal(requests.length, 0);
});

test('the booking always covers the real cost, even if all the output is used', async () => {
  const { ask, requests, rows } = setup([say('x')]);
  await ask('Who was Vito?');
  assert.ok(rows()[0].reserved_micro >= (JSON.stringify(requests[0]).length / 3) * 0.125 + 4096 * 0.5);
});

test('if the network drops the highest cost stays counted, if Claude rejects the request it does not', async () => {
  const down = setup([new Anthropic.APIConnectionError({ message: 'down' })]);
  await assert.rejects(down.ask('?'), Unavailable);
  assert.equal(down.rows()[0].cost_micro, null);
  assert.ok(down.budget.today().total > 0);
  const refused = setup([Anthropic.APIError.generate(400, { error: { message: 'no' } }, 'no', new Headers())]);
  await assert.rejects(refused.ask('?'), Unavailable);
  assert.equal(refused.rows().length, 0);
});

test('a refusal and a cut answer are explained', async () => {
  const r = setup([say('', 'refusal')]);
  await assert.rejects(r.ask('?'), Refused);
  assert.equal(r.rows()[0].cost_micro, 150);
  assert.match((await setup([say('Long', 'max_tokens')]).ask('?')).text, /^Long[\s\S]*stopped here/);
  await assert.rejects(setup([say('')]).ask('?'), Unavailable);
});

test('one question at a time for each person', async () => {
  let free;
  const { ask } = setup([() => new Promise((ok) => { free = () => ok(say('one')); }), say('two')]);
  const first = ask('a');
  await new Promise((ok) => setImmediate(ok));
  await assert.rejects(ask('b'), Busy);
  free();
  assert.equal((await first).text, 'one');
  assert.equal((await ask('c')).text, 'two');
});

test('permission removed half way: nothing else starts and nothing is handed over', async () => {
  let allowed = true;
  const { ask, requests } = setup([() => { allowed = false; return use('search', { text: 'x' }); }, say('secret')]);
  await assert.rejects(ask('?', { stillAllowed: () => allowed }), Stopped);
  assert.equal(requests.length, 1);
  allowed = true;
  const last = setup([() => { allowed = false; return say('secret'); }]);
  await assert.rejects(last.ask('?', { stillAllowed: () => allowed }), Stopped);
});

test('many documents at once do not go over the booked size', async () => {
  const many = (n) => ({ content: Array.from({ length: 30 }, (_, i) => ({ type: 'tool_use', id: `t${n}-${i}`, name: 'document', input: { id: 'long' } })), stop_reason: 'tool_use', usage });
  const { ask, requests, rows } = setup([many(0), say('x')], { knows: long });
  await ask('?');
  assert.ok(long.for({ personId: null, all: false }).document('long').length > 10_000);
  assert.match(JSON.stringify(requests[1]), /no room for more texts/);
  requests.forEach((r, i) => {
    assert.ok(JSON.stringify(r).length / 2 <= 92_000, `${i}: ${JSON.stringify(r).length}`);
    assert.ok(rows()[i].reserved_micro >= (JSON.stringify(r).length / 2) * 0.125);
  });
});

test('every attempt is booked: the library makes none in secret', () => {
  assert.equal(claude('fake').maxRetries, 0);
});

test('Claude is told the language of the archive and its words for the grades', async () => {
  const { ask, requests } = setup([say('x')], { knows: new Knowledge(inItalian) });
  await ask('?');
  const [{ text }] = requests[0].system;
  assert.match(text, /archive is in Italian/);
  assert.match(text, /Unresolved \(Irrisolto\)/);
  assert.match(text, /una persona vivente/);
});

test('a follow-up is about whoever was just named, and earlier answers are not disowned', async () => {
  const history = [{ role: 'user', text: 'Who was in the war?' }, { role: 'assistant', text: 'Vito and a Lattanzi.' }];
  const { ask, requests } = setup([say('x')]);
  await ask('Tell me more about the Lattanzi', { history });
  assert.deepEqual(requests[0].messages.map((m) => m.content), ['Who was in the war?', 'Vito and a Lattanzi.', 'Tell me more about the Lattanzi']);
  const [{ text }] = requests[0].system;
  assert.match(text, /The conversation/);
  assert.match(text, /surname alone .* the person just named/);
  assert.match(text, /no longer see .* open it again/);
});

test('Claude is told to keep a fact apart from the kinship, and to search lists with more than one word', async () => {
  const { ask, requests } = setup([say('x')]);
  await ask('?');
  const [{ text }] = requests[0].system;
  assert.match(text, /grade belongs to what the link or lead claims/);
  assert.match(text, /search several times, with different words/);
});
