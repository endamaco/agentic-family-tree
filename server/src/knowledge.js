/* What the chat can look up. One view per circle of living people, cut down before anything is indexed. */
import { createRequire } from 'node:module';
import { wordsFor } from './lang/index.js';
import { circle, fold, fullName, isLiving, viewFor } from './living.js';

const { kinship } = createRequire(import.meta.url)('../../site/js/kinship.js');

const MOST = 12_000, RESULTS = 12, EXCERPT = 400, VIEWS = 8;
const STOP = new Set(('a about an and are as at be by did do does for from had has have he her him his how i in is it its me my of on or our she so that the their them there they this to was we were what when where which who whose why with you your '
  + 'ad ai al alla alle agli anche c che chi ci come con cosa cui d da dal dalla dei del della delle degli di dove e ed era erano fu gli ha hanno il io l la le lo ma mi nel nella non per piu quando quale quali quanto quella quello questa questo sa se si sono su sua sul sulla suo suoi sue tra un una uno').split(' '));

const tokens = (text) => fold(text.normalize('NFC')).match(/[\p{L}\p{N}]+/gu) || [];
const cut = (text) => (text.length <= MOST ? text : `${text.slice(0, MOST)}\n[Cut here: the text is longer than this.]`);
const footless = (s) => s.replace(/\[\^[^\]]+\]/g, '');
const years = (p) => {
  const born = p.birth?.date && `${p.birth.about ? 'about ' : ''}${p.birth.date}`;
  return [born && `born ${born}`, p.death?.date && `died ${p.death.about ? 'about ' : ''}${p.death.date}`].filter(Boolean).join(', ');
};
const texts = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(texts) : []);

function leadText(l) {
  const c = l.candidate;
  return [`Lead ${l.id} (${l.grade}): ${l.claim}`, `Caution: ${l.caution}`, `What would settle it: ${l.toSettle}`,
    c && `Suggested ${c.role} of ${c.child}: ${c.name}${c.years ? `, ${c.years}` : ''}`,
    ...(l.siblings?.people || []).map((s) => `Suggested brother or sister of ${l.siblings.of}: ${s.name}${s.years ? `, ${s.years}` : ''}. ${s.text || ''}`),
    l.sources?.length && `Sources: ${l.sources.join(', ')}`].filter(Boolean).join('\n');
}
const sourceText = (s) => [`Source ${s.id}: ${s.title}`, s.repository, s.reference, s.url, s.quote && `Quoted text: “${s.quote}”`, s.note && `Note: ${s.note}`].filter(Boolean).join('\n');

class View {
  constructor(archive, viewer) {
    this.archive = archive;
    this.viewer = viewer;
    this.lang = wordsFor(archive);
    const { data, near, allowed, cleanQuestion } = viewFor(archive, viewer);
    Object.assign(this, { data, near, cleanQuestion });
    // The whole tree, to work out kinship, with nobody hidden left recognisable in it.
    this.masked = { ...archive, people: archive.people.map((p) => (allowed.has(p.id) ? p : { id: p.id, sex: p.sex, given: this.lang.hidden, surname: '' })) };
    const by = (list) => new Map(list.map((x) => [x.id, x]));
    this.people = by(data.people); this.leads = by(data.leads); this.sources = by(data.sources); this.artifacts = by(data.artifacts); this.events = by(data.events);
    this.#index();
    this.circleText = this.#circleText();
  }

  #index() {
    const { data } = this;
    this.entries = [
      ...data.people.map((p) => ({ kind: 'person', id: p.id, title: fullName(p), names: [p.nickname, ...(p.aka || [])].filter(Boolean).join(' '), text: [years(p), footless(p.story || '')].filter(Boolean).join('. ') })),
      ...data.leads.map((l) => ({ kind: 'lead', id: l.id, title: l.claim, grade: l.grade, text: leadText(l) })),
      ...data.artifacts.map((a) => ({ kind: 'document', id: a.id, title: a.title, text: [a.date, a.reference, a.summary, ...texts(a.facts), a.transcription].filter(Boolean).join('. ') })),
      ...data.sources.map((s) => ({ kind: 'source', id: s.id, title: s.title, text: [s.reference, s.quote, s.note].filter(Boolean).join('. ') })),
      ...data.events.map((e) => ({ kind: 'event', id: e.id, title: e.title, grade: e.grade, text: [e.date, e.text, `People: ${e.people.join(', ')}`].filter(Boolean).join('. ') })),
      ...data.places.map((p) => ({ kind: 'place', id: p.id, title: p.name, text: [p.region, p.note].filter(Boolean).join('. ') })),
      ...data.summary.sections.map((s) => ({ kind: 'story', id: s.id, title: s.title, text: footless(s.blocks.flatMap((b) => texts({ ...b, type: '' })).join(' ')) })),
    ];
    this.postings = new Map(); // word -> [[entry, weight]]
    const strip = (s) => String(s || '').replaceAll(this.lang.hidden, ' ');
    this.entries.forEach((e, i) => {
      const weight = new Map();
      const add = (text, w) => tokens(strip(text)).forEach((t) => weight.set(t, (weight.get(t) || 0) + w));
      add(e.title, 3); add(e.names, 3); add(e.text, 1);
      weight.forEach((w, t) => { if (!this.postings.has(t)) this.postings.set(t, []); this.postings.get(t).push([i, w]); });
    });
  }

  search(query) {
    const asked = [...new Set(tokens(this.cleanQuestion(query).replaceAll(this.lang.hidden, ' ')).filter((t) => !STOP.has(t) && (t.length > 1 || /\d/.test(t))))];
    const scores = new Map(), found = new Map();
    const hit = (t, q, part) => {
      const list = this.postings.get(t);
      const rarity = Math.log(1 + this.entries.length / list.length);
      for (const [i, w] of list) {
        scores.set(i, (scores.get(i) || 0) + part * rarity * (w / (w + 1.5)));
        if (!found.has(i)) found.set(i, new Set());
        found.get(i).add(q);
      }
    };
    for (const q of asked) {
      if (this.postings.has(q)) hit(q, q, 1);
      if (q.length < 5) continue;
      const stem = q.slice(0, Math.max(4, q.length - 2)); // marriage, marriages
      for (const t of this.postings.keys()) if (t !== q && t.startsWith(stem) && Math.abs(t.length - q.length) <= 2) hit(t, q, 0.4);
    }
    // An entry whose whole title was asked for comes before one that only mentions it.
    const named = (i) => { const t = tokens(this.entries[i].title); return t.filter((w) => asked.includes(w)).length / (t.length || 1); };
    return [...scores].map(([i, s]) => [i, s * (found.get(i).size / asked.length) ** 2 * (1 + named(i))])
      .sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, RESULTS)
      .map(([i]) => {
        const e = this.entries[i];
        return { kind: e.kind, id: e.id, title: e.title, ...(e.grade && { grade: e.grade }), excerpt: this.#excerpt(e, asked) };
      });
  }
  #excerpt(e, asked) {
    const text = (e.text || e.title).replace(/\s+/g, ' ');
    const plain = fold(text);
    const at = asked.map((q) => plain.indexOf(q.length > 5 ? q.slice(0, -2) : q)).filter((i) => i >= 0);
    const from = Math.max(0, (at.length ? Math.min(...at) : 0) - 80);
    return `${from ? '…' : ''}${text.slice(from, from + EXCERPT)}${from + EXCERPT < text.length ? '…' : ''}`;
  }

  has(kind, id) {
    const list = { person: this.people, document: this.artifacts, lead: this.leads, source: this.sources, event: this.events }[kind];
    return !!list?.has(id);
  }

  #line(id, more = '') { const p = this.people.get(id); return `- ${fullName(p)} (${id})${more}`; }

  card(id) {
    if (this.leads.has(id)) return cut(leadText(this.leads.get(id)));
    const p = this.people.get(id);
    if (!p) return null;
    const { links, events, leads, artifacts } = this.data;
    const up = links.filter((l) => l.child === id), down = links.filter((l) => l.parent === id);
    const spouses = [...new Set(down.flatMap((l) => links.filter((o) => o.child === l.child && o.parent !== id).map((o) => o.parent)))];
    const siblings = [...new Set(up.flatMap((l) => links.filter((o) => o.parent === l.parent && o.child !== id).map((o) => o.child)))];
    const hiddenChildren = this.archive.links.some((l) => l.parent === id && !this.people.has(l.child));
    const part = (title, rows) => (rows.length ? `\n${title}:\n${rows.join('\n')}` : '');
    const grade = (l) => `. Link ${l.grade}: ${l.reason} [sources: ${l.sources.join(', ')}]`;
    return cut([`${fullName(p)} (id ${id})`, isLiving(p) && 'A living person.', (p.nickname || p.aka?.length) && `Also called: ${[p.nickname, ...(p.aka || [])].filter(Boolean).join(', ')}`,
      years(p), p.story && footless(p.story),
      part('Parents', up.map((l) => this.#line(l.parent, `, ${l.role}${grade(l)}`))),
      part('Partner', spouses.map((s) => this.#line(s))),
      part('Children', down.map((l) => this.#line(l.child, grade(l)))),
      hiddenChildren && '\nAlso has living children, whom this chat cannot talk about.',
      part('Brothers and sisters', siblings.map((s) => this.#line(s))),
      part('Events', events.filter((e) => e.people.includes(id)).map((e) => `- ${e.date || e.dateText || 'no date'}: ${e.title}. ${e.text} (${e.grade}) [sources: ${e.sources.join(', ')}]`)),
      part('Leads, not proven', leads.filter((l) => l.people.includes(id) || l.candidate?.child === id || l.siblings?.of === id).map((l) => `- ${l.id} (${l.grade}): ${l.claim}`)),
      part('Documents', artifacts.filter((a) => a.people.includes(id)).map((a) => `- ${a.id}: ${a.title}`)),
    ].filter(Boolean).join('\n'));
  }

  document(id) {
    if (this.sources.has(id)) return cut(sourceText(this.sources.get(id)));
    const a = this.artifacts.get(id);
    if (!a) return this.#chapter(id);
    return cut([`Document ${a.id}: ${a.title}`, a.date && `Date: ${a.date}`, a.reference, a.summary && `Summary: ${a.summary}`,
      a.people.length && `People in the tree: ${a.people.join(', ')}`, ...(a.facts || []).map((f) => `${f.label}: ${f.value}`),
      this.sources.has(a.source) && sourceText(this.sources.get(a.source)), a.transcription && `Transcription:\n${a.transcription}`].filter(Boolean).join('\n'));
  }

  /** A part of the family story. */
  #chapter(id) {
    const e = this.entries.find((x) => x.kind === 'story' && x.id === id);
    return e ? cut(`${e.title}\n${e.text}`) : null;
  }

  /** What b is to a, worked out on the whole tree; a hidden person on the way is never named. */
  kinship(a, b) {
    if (!this.people.has(a) || !this.people.has(b)) return null;
    const who = (id) => fullName(this.people.get(id));
    if (a === b) return `${who(a)} is the same person.`;
    return `What ${who(b)} is to ${who(a)}: ${kinship(this.masked, a).label(b)}. (“you” and “your” mean ${who(a)}.)`;
  }

  #circleText() {
    const living = this.data.people.filter(isLiving);
    if (!living.length) return 'No living person can be talked about in this conversation.';
    const { links } = this.data;
    const lines = living.map((p) => {
      const parents = links.filter((l) => l.child === p.id).map((l) => l.parent);
      return `${p.id} | ${fullName(p)} | ${years(p)} | ${parents.length ? `parents: ${parents.join(', ')}` : ''}`;
    });
    const me = this.people.get(this.viewer.personId);
    return [me && `The person writing is ${fullName(me)} (${me.id}): “I” and “my” mean this person.`,
      'Living people the person writing may ask about (id | name | dates | links). Nothing else is known about them.', ...lines].filter(Boolean).join('\n');
  }
}

export class Knowledge {
  constructor(archive) {
    this.archive = archive;
    this.lang = wordsFor(archive);
    this.views = new Map();
    this.core = this.#core();
  }

  #core() {
    const { data } = viewFor(this.archive, { personId: null, all: false });
    const parent = (id, role) => { const l = data.links.find((x) => x.child === id && x.role === role); return l ? `${l.parent} (${l.grade})` : '-'; };
    return ['People in the tree who have died: id | name | dates | father (grade) | mother (grade)',
      ...data.people.map((p) => `${p.id} | ${fullName(p)}${p.nickname ? `, called ${p.nickname}` : ''} | ${years(p)} | ${parent(p.id, 'father')} | ${parent(p.id, 'mother')}`),
      '', 'Parents suggested by the leads, not proven: lead | grade | of whom | role | name',
      ...data.leads.filter((l) => l.candidate).map((l) => `${l.id} | ${l.grade} | ${l.candidate.child} | ${l.candidate.role} | ${l.candidate.name}${l.candidate.years ? `, ${l.candidate.years}` : ''}`),
    ].join('\n');
  }

  for({ personId, all }) {
    const key = JSON.stringify([!!all, circle(this.archive, personId).size ? personId : null]);
    let view = this.views.get(key);
    if (!view) view = new View(this.archive, { personId, all });
    this.views.delete(key);
    this.views.set(key, view); // the most recent stay
    if (this.views.size > VIEWS) this.views.delete(this.views.keys().next().value);
    return view;
  }
}
