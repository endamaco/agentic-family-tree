/* Shared lookups and formatting. */
(function () {
  'use strict';
  const A = window.ARCHIVE;
  const byId = (list) => new Map(list.map((x) => [x.id, x]));
  const words = window.LANG[A.config.language || 'en'];
  const kin = Kinship.kinship(A, A.config.rootPerson, words.kin);
  const branchByNumber = new Map((A.config.branches || []).map((b) => [b.ahnentafel, b]));

  const slots = kin.leadSlots(A.leads); // the suggested ancestors, by their place in the tree

  const ui = {
    data: A,
    words,
    slots,
    kin,
    people: byId(A.people),
    places: byId(A.places),
    sources: byId(A.sources),
    artifacts: byId(A.artifacts),

    esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    media: (path) => (window.MEDIA && window.MEDIA[path]) || path,
    name: (p) => `${p.given} ${p.surname}`.trim(),
    initials: (p) => (p.given[0] || '') + (p.surname[0] || ''),
    isLiving: (p) => p.living !== false,
    year: (date) => (date ? Number(date.slice(0, 4)) : null),

    date(date, text) {
      if (text) return text;
      if (!date) return '';
      return words.date(date);
    },

    /* A living person shows when they were born; somebody who may be living shows nothing. */
    lifeDates(p) {
      if (p.living === true) return p.birth ? words.bornShort(ui.year(p.birth.date)) : words.living;
      if (ui.isLiving(p)) return '';
      const b = ui.year(p.birth?.date), d = ui.year(p.death?.date);
      const born = b ? `${p.birth.about ? words.about : ''}${b}` : '?';
      return b || d ? `${born}–${d || '?'}` : '';
    },

    bornOn(p) {
      if (p.living !== true || !p.birth) return ui.lifeDates(p);
      return words.livingBorn(p.sex, p.birth.date);
    },

    /* "Zio, 1952–1952": how someone is related, with their years. */
    relation: (id) => [kin.label(id), ui.lifeDates(ui.people.get(id)).replace(words.living, '')].filter(Boolean).join(', '),

    alsoKnown: (p) => [p.nickname && words.nickname(p.sex, p.nickname), p.aka?.length && words.aka(p.sex, p.aka)].filter(Boolean).join(', '),

    branchList: (id) => kin.branches(id).map((n) => branchByNumber.get(n)).filter(Boolean),
    colorClass(id) {
      const b = ui.branchList(id);
      return b.length === 1 ? `c-${b[0].color}` : 'c-none';
    },
    branchColor: (number) => branchByNumber.get(number)?.color || 'none',
    /* The branch a place of the tree belongs to: the number of the grandparent below it. */
    branchOf: (n) => (n < 4 ? n : n >> (Math.floor(Math.log2(n)) - 2)),
    placeOf: (id) => kin.number(id) ?? [...slots].find(([, l]) => l.id === id)?.[0] ?? null,

    eventsOf: (id) => A.events.filter((e) => (e.people || []).includes(id)).sort(ui.byDate),
    byDate: (a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')),
    linksOf: (id) => A.links.filter((l) => l.child === id || l.parent === id),
    leadArtifacts: (l) => A.artifacts.filter((a) => (l.sources || []).includes(a.source)),
    leadsAbove: (id) => (id ? A.leads.filter((l) => l.candidate?.child === id && l.grade === 'Possible') : []),
    suggestedSiblings: (id) => (id ? A.leads.filter((l) => l.grade === 'Possible' && l.siblings?.of === id)
      .flatMap((l) => l.siblings.people.map((s) => ({ ...s, grade: l.grade, lead: l.id }))) : []),
    leadsOf: (id) => A.leads.filter((l) => (l.people || []).includes(id) || l.candidate?.child === id),

    sourcesOf(id) {
      const ids = [...ui.linksOf(id), ...ui.eventsOf(id), ...ui.leadsOf(id)].flatMap((x) => x.sources || []);
      return [...new Set(ids)].map((s) => ui.sources.get(s));
    },
    artifactsOf(id) {
      const fromEvents = ui.eventsOf(id).flatMap((e) => e.artifacts || []);
      const direct = A.artifacts.filter((a) => (a.people || []).includes(id)).map((a) => a.id);
      return [...new Set([...direct, ...fromEvents])].map((a) => ui.artifacts.get(a));
    },

    slotName: words.slotName,

    webLink: (s, text) => (/^https?:/.test(s.url || '')
      ? `<a href="${ui.esc(s.url)}" target="_blank" rel="noreferrer noopener">${ui.esc(text)}</a>` : ''),
    recordLinks: (artifacts) => [...new Set(artifacts.map((a) => a.source))].map((id) => ui.sources.get(id))
      .filter((s) => s && ui.webLink(s, s.title)).map((s) => `<p class="source-ref">${words.openOriginal} ${ui.webLink(s, s.title)}</p>`).join(''),
    sourceLine(id) {
      const s = ui.sources.get(id);
      if (!s) return ui.esc(id);
      return [ui.webLink(s, s.title) || ui.esc(s.title), ...[s.repository, s.reference].filter(Boolean).map(ui.esc)].join(', ');
    },
    sourceBlock(id) {
      const s = ui.sources.get(id);
      if (!s) return '';
      const link = ui.webLink(s, s.url && words.openOriginalOn(new URL(s.url).hostname));
      return `<div><strong>${ui.esc(s.title)}</strong>
        <p class="source-ref">${[s.repository, s.reference, s.accessed && words.seenOn(ui.date(s.accessed))].filter(Boolean).map(ui.esc).join(', ')}</p>
        ${s.quote ? `<blockquote>${ui.esc(s.quote)}</blockquote>` : ''}
        ${s.note ? `<p class="source-ref">${ui.esc(s.note)}</p>` : ''}${link && `<p class="source-ref">${link}</p>`}</div>`;
    },
    gradeName: (g) => words.grades[g] || g || '',
    eventName: (type) => words.events[type] || type || '',
    grade: (g) => (g ? `<span class="grade ${ui.esc(g)}">${ui.esc(ui.gradeName(g))}</span>` : ''),
    personButton(id, extra) {
      const p = ui.people.get(id);
      return `<button type="button" class="person-link ${ui.colorClass(id)}" data-person="${ui.esc(id)}"><span class="dot"></span>${ui.esc(ui.name(p))}${extra ? `<small>${ui.esc(extra)}</small>` : ''}</button>`;
    },
    leadButton(l, n, extra) {
      return `<button type="button" class="person-link c-${ui.branchColor(ui.branchOf(n))}" data-lead="${ui.esc(l.id)}"><span class="dot"></span>${ui.esc(l.candidate.name)}${extra ? `<small>${ui.esc(extra)}</small>` : ''}</button>`;
    },
    /* The chain from the root to place `n`, folded, with its weakest step in the heading. */
    chain(n) {
      const found = n > 3 ? kin.chain(n, slots) : null;
      if (!found) return '';
      const { steps, weakest } = found;
      const called = (s) => (s.id ? ui.name(ui.people.get(s.id)).trim() : s.lead.candidate.name);
      const why = ({ lead, link }) => (lead ? words.settledBy(lead.toSettle) : words.restsOn(link.reason));
      const step = (s) => `<li${s === weakest ? ' class="weakest"' : ''}>
        ${s.id ? ui.personButton(s.id, kin.label(s.id)) : ui.leadButton(s.lead, s.n, s.lead.candidate.years)}
        ${s.grade ? ui.grade(s.grade) : ''}${s === weakest ? `<p class="muted">${ui.esc(why(s))}</p>` : ''}</li>`;
      const heading = weakest
        ? `${words.weakest} <strong>${ui.esc(words.fromTo(called(steps[steps.indexOf(weakest) - 1]), called(weakest)))}</strong> ${ui.grade(weakest.grade)}`
        : words.noWeakLink;
      return `<details class="chain"><summary>${heading}</summary><ol>${steps.map(step).join('')}</ol></details>`;
    },
    thumbs(artifacts) {
      return artifacts.length ? `<div class="thumbs">${artifacts.map((a) =>
        `<button type="button" data-artifact="${ui.esc(a.id)}"><img src="${ui.esc(ui.media(a.crop || a.file))}" alt="${ui.esc(a.title)}"></button>`).join('')}</div>` : '';
    },
  };
  window.UI = ui;
})();
