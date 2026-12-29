/* Who may read what about living people in the chat. Everything Claude receives is cut down here first. */
import { wordsFor } from './lang/index.js';

const YEAR = new Date().getFullYear();

/* Kinds of source old enough, or public enough, that a first name alone says nothing about a living relative. */
const HISTORIC = new Set(['gazette', 'database', 'book', 'index', 'inventory', 'civil record', 'study', 'inscription', 'law', 'website', 'web page', 'search-summary']);
/* Notices and newspapers name mourners and neighbours: only the old ones are history. */
const PRESS = new Set(['notice', 'newspaper']);
const PRESENT = YEAR - 81;
function isHistoric(s) {
  if (HISTORIC.has(s?.type)) return true;
  const years = `${s?.title} ${s?.reference || ''}`.match(/\b1[5-9]\d\d\b|\b20\d\d\b/g);
  return PRESS.has(s?.type) && !!years && Math.max(...years) < PRESENT;
}

/* A record made a century ago or more names nobody alive today, whatever the name. */
const RECORDS = new Set(['gazette', 'database', 'book', 'index', 'inventory', 'civil record', 'parish record', 'court record', 'military record', 'census', ...PRESS]);
const CENTURY = YEAR - 99;
function isCenturyOld(s, ...more) {
  const years = [s?.title, s?.reference, s?.quote, ...more].join(' ').match(/(?<!\d)(?:1[5-9]|20)\d\d(?!\d)/g);
  return RECORDS.has(s?.type) && !!years && Math.max(...years) < CENTURY;
}

export const isLiving = (p) => p.living !== false;
export const fullName = (p) => `${p.given} ${p.surname || ''}`.trim();

/** Self, spouse (the other parent of a child), parents, children, and whoever shares a parent. Leads never count. */
export function circle(data, personId) {
  if (!data.people.some((p) => p.id === personId)) return new Set();
  const parentsOf = (id) => data.links.filter((l) => l.child === id).map((l) => l.parent);
  const childrenOf = (id) => data.links.filter((l) => l.parent === id).map((l) => l.child);
  const parents = parentsOf(personId), children = childrenOf(personId);
  return new Set([personId, ...parents, ...children, ...children.flatMap(parentsOf), ...parents.flatMap(childrenOf)]);
}

/** Lower case, no accents, and exactly as long as the text, so positions match. */
export function fold(text) {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '’') { out += "'"; continue; }
    const f = c.normalize('NFD')[0].toLowerCase();
    out += f.length === 1 ? f : c;
  }
  return out;
}

/* Names that are also everyday words, in the languages of the site: written small in a question, they are the word. */
const COMMON = new Set(('april art august bill chase dawn dean drew faith frank grant guy hope joy june major mark may miles rich sue summer ward will '
  + 'alba felice fiore franco gioia giusto grazia libero luce marina massima massimo modesto pace perla salvo santa santo serena sereno severo speranza vera vero viola vittoria').split(' '));
/* “Ellen, 1631”, “Rocco del 1873”: somebody of another century. */
const DATED = /^\s*(?:(?:called|detto|detta)\s+\p{L}+,?\s*)?(?:,|\(|of|in|(?:was |, )?born in|del|nel|nat[oa] nel|nacque(?:\s+\p{L}+)? nel)\s*\(?(\d{4})(?!\d)/u;
const longAgo = (after) => { const year = Number(after.match(DATED)?.[1]); return year >= 1500 && year < CENTURY; };
const SAINTS = ['san', 'santa', 'santo', "sant'", 's.', 'saint', 'st', 'st.'];

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const words = (s) => fold(s.normalize('NFC')).split(/\s+/).filter(Boolean);
const joined = (s) => words(s).join(' ');
const JOINT = '(?:[\\s\\-_+]|%20)+';

/** A function that hides the names of `hidden` people, sparing those of `shown` people. */
function censor(hidden, shown, others, HIDDEN) {
  const names = new Map(); // folded name -> 'keep' | 'full' | 'first'
  const both = (a, b) => [`${a} ${b}`, `${b} ${a}`];
  const called = (p) => [p.given, p.given.split(' ')[0], p.nickname, ...(p.aka || [])].filter(Boolean);
  for (const p of hidden) {
    for (const n of called(p)) {
      if (p.surname) both(n, p.surname).forEach((x) => names.set(joined(x), 'full'));
      if (!names.has(joined(n))) names.set(joined(n), 'first');
    }
  }
  const firsts = [...names].filter(([, kind]) => kind === 'first').map(([n]) => n);
  for (const n of firsts) for (const saint of SAINTS) names.set(`${saint} ${n}`, 'keep');
  for (const p of shown) {
    for (const n of called(p)) if (p.surname) both(n, p.surname).forEach((x) => names.set(joined(x), 'keep'));
    if (p.given.includes(' ') && names.get(joined(p.given)) !== 'full') names.set(joined(p.given), 'keep');
  }
  for (const n of others) if (n.includes(' ') && names.get(joined(n)) !== 'full') names.set(joined(n), 'keep');
  if (!firsts.length) return (text) => text;

  const alternatives = [...names.keys()].sort((a, b) => b.length - a.length)
    .map((n) => n.split(' ').map(escape).join(JOINT).replace(`${escape("sant'")}${JOINT}`, `${escape("sant'")}\\s*`));
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives.join('|')})(?![\\p{L}\\p{N}])`, 'gu');
  const surnames = new Set(hidden.map((p) => joined(p.surname || '')).filter(Boolean));
  const kindOf = (match) => names.get(match.replace(/%20|[\s\-_+]+/g, ' ')) ?? (match.startsWith("sant'") ? 'keep' : 'first');

  /* mode: 'ours' hides first names too, 'historic' only full names, 'question' first names that nobody else has. */
  return (text, mode, spared = new Set()) => {
    const original = text.normalize('NFC');
    let out = '', from = 0;
    for (const m of fold(original).matchAll(pattern)) {
      const kind = kindOf(m[0]);
      if (kind === 'keep' || longAgo(original.slice(m.index + m[0].length))) continue;
      if (kind === 'first') {
        if (mode === 'historic' || spared.has(m[0].split(' ')[0])) continue;
        const small = /^\p{Ll}/u.test(original.slice(m.index));
        if (small && (mode !== 'question' || COMMON.has(m[0]))) continue;
        const after = original.slice(m.index + m[0].length);
        // Followed by somebody else's surname, it is somebody else.
        const next = after.match(/^\s+(\p{Lu}[\p{L}'’]+)/u)?.[1];
        if (next && !names.has(fold(next)) && !surnames.has(fold(next))) continue;
      }
      out += original.slice(from, m.index) + HIDDEN;
      from = m.index + m[0].length;
    }
    return from ? out + original.slice(from) : original;
  };
}

/** The archive as one viewer may see it in the chat. `all` is the administrator. */
export function viewFor(data, { personId, all }) {
  const lang = wordsFor(data);
  const near = circle(data, personId);
  const allowed = new Set(data.people.filter((p) => all || !isLiving(p) || near.has(p.id)).map((p) => p.id));
  const hidden = data.people.filter((p) => !allowed.has(p.id));
  const shown = data.people.filter((p) => allowed.has(p.id));
  const byId = new Map(shown.map((p) => [p.id, p]));
  const suggested = data.leads.flatMap((l) => [l.candidate?.name, ...(l.siblings?.people || []).map((s) => s.name)]).filter(Boolean);
  const hide = censor(hidden, shown, suggested, lang.hidden);

  const firstWords = (list) => new Set(list.flatMap(words));
  /** First names that stay readable in a record, because it is about dead people who bear them. */
  const spared = (ids = [], names = []) => firstWords([...ids.map((id) => byId.get(id)).filter((p) => p && !isLiving(p)).map((p) => p.given), ...names]);

  const deep = (value, mode, keep) => {
    if (typeof value === 'string') {
      if (/^https?:/.test(value)) return hide(value, 'historic') === value.normalize('NFC') ? value : undefined;
      return hide(value, mode, keep);
    }
    if (Array.isArray(value)) return value.map((v) => deep(v, mode, keep)).filter((v) => v !== undefined);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, deep(v, mode, keep)]).filter(([, v]) => v !== undefined));
    return value;
  };
  const only = (ids) => (ids || []).filter((id) => allowed.has(id));
  const relatives = (id) => data.links.flatMap((l) => (l.child === id ? [l.parent] : l.parent === id ? [l.child] : []));
  /** Parents, children, brothers and sisters: the people a card or a link naturally names. */
  const family = (...ids) => ids.flatMap((id) => [id, ...relatives(id), ...relatives(id).flatMap(relatives)]);
  const sourceOf = new Map(data.sources.map((s) => [s.id, s]));

  const ancestors = spared(data.people.map((p) => p.id), suggested);
  const people = shown.map((p) => {
    if (!isLiving(p)) return { ...p, ...(p.story && { story: hide(p.story, 'ours', spared(family(p.id))) }) };
    const { id, given, surname, aka, nickname, sex, living, birth } = p;
    return { id, given, surname, aka, nickname, sex, living, ...(birth?.date && { birth: { date: birth.date } }) };
  });
  const links = data.links.filter((l) => allowed.has(l.child) && allowed.has(l.parent))
    .map((l) => ({ ...l, reason: hide(l.reason || '', 'ours', spared(family(l.child, l.parent))) }));
  const events = data.events.map((e) => ({ ...deep(e, 'ours', spared(e.people)), id: e.id, people: only(e.people), sources: e.sources, artifacts: e.artifacts }));
  const leads = data.leads.map((l) => {
    const names = [l.candidate?.name, ...(l.siblings?.people || []).map((s) => s.name)].filter(Boolean);
    const lead = { ...deep(l, 'ours', spared([...(l.people || []), l.candidate?.child, l.siblings?.of], names)), id: l.id, people: only(l.people), sources: l.sources };
    // The person a suggestion hangs from may be a living one, or another suggestion.
    const known = (id) => !data.people.some((p) => p.id === id) || allowed.has(id);
    if (l.candidate) lead.candidate = known(l.candidate.child) ? { ...lead.candidate, child: l.candidate.child, id: l.candidate.id } : undefined;
    if (l.siblings) lead.siblings = known(l.siblings.of) ? { ...lead.siblings, of: l.siblings.of } : undefined;
    return lead;
  });
  const sources = data.sources.map((s) => {
    const mode = isHistoric(s) ? 'historic' : 'ours';
    const seen = { ...deep(s, mode), id: s.id, type: s.type, ...(isCenturyOld(s) && { title: s.title, quote: s.quote }) };
    if (s.note) seen.note = hide(s.note, 'ours'); // ours, written today
    if (s.type === 'statement' && hidden.length && [s.quote, s.note].some((t) => t && hide(t, 'ours') !== t.normalize('NFC'))) {
      return { id: s.id, type: s.type, title: seen.title, accessed: s.accessed, quote: lang.withheld, note: '' };
    }
    return seen;
  });
  const artifacts = data.artifacts.map((a) => {
    const old = isHistoric(sourceOf.get(a.source));
    const mode = old ? 'historic' : 'ours';
    const keep = new Set(old ? ancestors : spared(a.people));
    const { file, crop, ...rest } = a;
    const century = isCenturyOld(sourceOf.get(a.source), a.date, a.dateText, a.transcription);
    // Whoever an old record itself names is spared in what we say about it.
    if (old && isHistoric({ ...sourceOf.get(a.source), type: 'notice' })) words(a.transcription || '').forEach((w) => keep.add(w.replace(/[^\p{L}']/gu, '')));
    return { ...deep(rest, mode, keep), ...(century && { title: a.title, transcription: a.transcription }), id: a.id, source: a.source, related: a.related, people: only(a.people), summary: hide(a.summary || '', 'ours', keep), facts: deep(a.facts || [], 'ours', keep) };
  });
  return {
    allowed, near,
    data: {
      people, links, events, leads, sources, artifacts,
      places: deep(data.places, 'ours', ancestors), summary: deep(data.summary, 'ours', ancestors), research: { rounds: [] },
    },
    cleanQuestion: (text) => hide(String(text), 'question', firstWords([...shown.flatMap((p) => [p.given, p.nickname, ...(p.aka || [])]).filter(Boolean), ...suggested])),
  };
}
