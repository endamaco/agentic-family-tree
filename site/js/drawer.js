/* The side panel: a person, an empty slot, a lead or a place. */
(function () {
  'use strict';
  const ui = window.UI;
  const { esc, words } = ui;
  const W = words.drawer;
  const drawer = document.getElementById('drawer');
  let opener = null;

  function show(html) {
    if (drawer.hidden) opener = document.activeElement;
    drawer.innerHTML = `<button type="button" class="close" data-close>${words.close}</button>${html}`;
    drawer.hidden = false;
    drawer.scrollTop = 0;
    drawer.querySelector('[data-close]').focus({ preventScroll: true });
  }
  function close() {
    if (drawer.hidden) return false;
    drawer.hidden = true;
    opener?.focus?.({ preventScroll: true });
    return true;
  }

  const leadItem = (l) => `<li>${ui.grade(l.grade)}<p>${esc(l.claim)}</p>
    <p class="muted">${W.caution} ${esc(l.caution)}</p><p class="muted">${esc(words.settledBy(l.toSettle))}</p>
    ${ui.thumbs(ui.leadArtifacts(l))}
    ${(l.sources || []).map((s) => `<p class="source-ref">${words.source}: ${ui.sourceLine(s)}</p>`).join('')}</li>`;
  const suggestedParents = (id) => {
    const above = ui.leadsAbove(id);
    return above.length ? `<h3>${W.suggestedParents}</h3><ul class="rows">${above.map(leadItem).join('')}</ul>` : '';
  };

  const suggestedSiblings = (id) => {
    const found = ui.suggestedSiblings(id);
    const key = (s) => s.sources.join();
    const proof = (s) => ui.thumbs(ui.leadArtifacts(s)) + s.sources.map((x) => `<p class="source-ref">${words.source}: ${ui.sourceLine(x)}</p>`).join('');
    // Neighbours that rest on the same source show it once, under the last of them.
    return found.length ? `<h3 data-group="siblings">${W.suggestedSiblings}</h3><ul class="rows">${found.map((s, i) => `<li>
      <strong>${esc(s.name)}</strong> ${s.years ? `<span class="muted">${esc(s.years)}</span>` : ''} ${ui.grade(s.grade)}
      ${s.text ? `<p>${esc(s.text)}</p>` : ''}${found[i + 1] && key(found[i + 1]) === key(s) ? '' : proof(s)}</li>`).join('')}</ul>` : '';
  };

  const siblingsButton = (n) => (n ? `<button type="button" class="button" data-siblings>${W.siblingsButton(n)}</button>` : '');
  const toSiblings = () => drawer.querySelector('[data-group=siblings]')?.scrollIntoView({ block: 'start' });

  const openSlots = () => ui.data.research.rounds.at(-1)?.openSlots || [];

  const relationRow = (id, note) => `<li>${ui.personButton(id, ui.relation(id))}${note || ''}</li>`;
  const linkNote = (l) => `<p class="muted">${ui.grade(l.grade)} ${esc(l.reason)}</p>`;

  function family(id) {
    const links = ui.data.links;
    const up = links.filter((l) => l.child === id);
    const down = links.filter((l) => l.parent === id);
    const partners = new Set(down.flatMap((l) => links.filter((o) => o.child === l.child && o.parent !== id).map((o) => o.parent)));
    const group = (title, rows, name) => (rows.length ? `<h3${name ? ` data-group="${name}"` : ''}>${title}</h3><ul class="rows">${rows.join('')}</ul>` : '');
    return group(W.parents, up.map((l) => relationRow(l.parent, linkNote(l))))
      + suggestedParents(id)
      + group(partners.size > 1 ? W.spouses : W.spouse, [...partners].map((p) => relationRow(p)))
      + group(W.children, down.map((l) => relationRow(l.child, linkNote(l))))
      + group(W.siblings, ui.kin.siblings(id).map((s) => relationRow(s)), 'siblings')
      + suggestedSiblings(id)
      || `<p class="muted">${W.noFamily}</p>`;
  }

  function story(p) {
    const events = ui.eventsOf(p.id);
    const artifacts = ui.artifactsOf(p.id);
    const fallback = ui.isLiving(p)
      ? W.onlyName(p.given, Boolean(p.birth?.date), p.living === true)
      : W.noStory(p.given);
    return `<p class="story">${esc(p.story || fallback)}</p>
      ${artifacts.length ? `<h3>${W.documents}</h3>${ui.thumbs(artifacts)}${ui.recordLinks(artifacts)}` : ''}
      ${events.length ? `<h3>${W.lifeEvents}</h3><ul class="rows">${events.map((e) => `<li>
        <strong>${esc(e.title)}</strong>
        <p class="muted">${[ui.date(e.date, e.dateText), ui.places.get(e.place)?.name].filter(Boolean).map(esc).join(', ')} ${ui.grade(e.grade)}</p>
        ${e.text ? `<p>${esc(e.text)}</p>` : ''}
        ${(e.sources || []).map((s) => `<p class="source-ref">${words.source}: ${ui.sourceLine(s)}</p>`).join('')}</li>`).join('')}</ul>` : ''}`;
  }

  function notes(p) {
    const leads = ui.leadsOf(p.id);
    const n = ui.kin.number(p.id);
    const open = n ? openSlots().filter((s) => s.number === 2 * n || s.number === 2 * n + 1) : [];
    return `${p.notes ? `<p>${esc(p.notes)}</p>` : ''}
      ${leads.length ? `<h3>${W.leads}</h3><ul class="rows">${leads.map(leadItem).join('')}</ul>` : ''}
      ${open.length ? `<h3>${W.nextRecord}</h3><ul class="rows">${open.map((s) => `<li><strong>${esc(ui.slotName(s.number))}</strong><p>${esc(s.record)}</p></li>`).join('')}</ul>` : ''}
      ${!p.notes && !leads.length && !open.length ? `<p class="muted">${W.noNotes}</p>` : ''}`;
  }

  function person(id, tab = 'story') {
    const p = ui.people.get(id);
    if (!p) return;
    const sources = ui.sourcesOf(id);
    const tabs = {
      story: () => story(p),
      family: () => family(id),
      sources: () => (sources.length ? `<ul class="rows">${sources.map((s) => `<li>${ui.sourceBlock(s.id)}</li>`).join('')}</ul>` : `<p class="muted">${W.noSources}</p>`),
      notes: () => notes(p),
    };
    const facts = [ui.kin.label(id), ui.bornOn(p), ui.alsoKnown(p)].filter(Boolean);
    const portrait = p.photo
      ? `<img class="medallion" src="${esc(ui.media(p.photo))}" alt="">`
      : `<span class="medallion" aria-hidden="true">${esc(ui.initials(p))}</span>`;
    const siblings = ui.kin.siblings(id).length + ui.suggestedSiblings(id).length;
    show(`<div class="who ${ui.colorClass(id)}">${portrait}<div><h2>${esc(ui.name(p))}</h2>${facts.map((f) => `<p>${esc(f)}</p>`).join('')}</div></div>
      ${ui.kin.place(id) ? `<button type="button" class="button" data-show-in-tree="${esc(id)}">${W.showInTree}</button>` : ''}
      ${siblingsButton(siblings)}
      ${ui.chain(ui.placeOf(id))}
      <div class="tabs" role="tablist">${Object.keys(tabs).map((t) => `<button type="button" role="tab" aria-selected="${t === tab}" data-tab="${t}">${W.tabs[t]}</button>`).join('')}</div>
      <div role="tabpanel">${tabs[tab]()}</div>`);
    drawer.querySelector('[data-siblings]')?.addEventListener('click', () => {
      person(id, 'family');
      toSiblings();
    });
    drawer.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
      person(id, b.dataset.tab);
      drawer.querySelector(`[data-tab="${b.dataset.tab}"]`).focus();
    }));
  }

  function slot(n) {
    const child = ui.kin.atNumber(n >> 1);
    const next = openSlots().find((s) => s.number === n);
    const leads = ui.data.leads.filter((l) => l.candidate && l.candidate.child === child && l.candidate.role === (n & 1 ? 'mother' : 'father'));
    show(`<div class="who c-none"><span class="medallion" aria-hidden="true">?</span><div><h2>${W.unknown}</h2><p>${esc(ui.slotName(n))}</p></div></div>
      ${child ? `<p>${W.parentOf} ${ui.personButton(child)}</p>` : `<p>${W.belowFirst}</p>`}
      ${next ? `<h3>${W.nextRecord}</h3><p>${esc(next.record)}</p>` : ''}
      ${leads.length ? `<h3>${W.slotLeads}</h3><ul class="rows">${leads.map(leadItem).join('')}</ul>` : ''}`);
  }

  function place(id) {
    const pl = ui.places.get(id);
    const events = ui.data.events.filter((e) => e.place === id).sort(ui.byDate);
    const years = events.map((e) => ui.year(e.date)).filter(Boolean);
    const people = new Set(events.flatMap((e) => e.people || []));
    const images = new Set([...events.flatMap((e) => e.artifacts || []), ...ui.data.artifacts.filter((a) => a.place === id).map((a) => a.id)]);
    const rows = (filter) => {
      const q = filter.trim().toLowerCase();
      return events.flatMap((e) => (e.people?.length ? e.people : [null]).map((pid) => ({ e, pid })))
        .filter(({ e, pid }) => !q || `${pid ? ui.name(ui.people.get(pid)) : ''} ${e.title} ${ui.eventName(e.type)}`.toLowerCase().includes(q))
        .map(({ e, pid }) => `<li>${pid ? ui.personButton(pid) : ''}<p class="muted">${esc(e.title)} ${esc(ui.date(e.date, e.dateText))} ${ui.grade(e.grade)}</p></li>`).join('');
    };
    show(`<div class="who c-none"><div><h2>${esc(pl.name)}</h2><p>${esc(pl.region || '')}</p></div></div>
      <p>${years.length ? `${Math.min(...years)}–${Math.max(...years)}` : W.noDates}</p>
      <p>${W.totals(people.size, events.length, images.size)}</p>
      ${pl.note ? `<p class="muted">${esc(pl.note)}</p>` : ''}
      ${(pl.sources || []).map((s) => `<p class="source-ref">${words.source}: ${ui.sourceLine(s)}</p>`).join('')}
      ${events.length ? `<input type="search" class="button" id="place-filter" placeholder="${W.searchPlace}" aria-label="${W.searchPlace}"><ul class="rows" id="place-rows">${rows('')}</ul>` : ''}`);
    drawer.querySelector('#place-filter')?.addEventListener('input', (ev) => {
      drawer.querySelector('#place-rows').innerHTML = rows(ev.target.value);
    });
  }

  function lead(id) {
    const l = ui.data.leads.find((x) => x.id === id);
    show(`<div class="who c-none"><span class="medallion" aria-hidden="true">?</span><div><h2>${esc(l.candidate?.name || W.lead)}</h2><p>${W.unproven}</p></div></div>
      ${siblingsButton(ui.suggestedSiblings(l.candidate?.id).length)}
      ${ui.chain(ui.placeOf(id))}
      <ul class="rows">${leadItem(l)}</ul>
      ${suggestedSiblings(l.candidate?.id)}
      ${suggestedParents(l.candidate?.id)}
      ${(l.people || []).map((p) => `<p>${ui.personButton(p)}</p>`).join('')}`);
    drawer.querySelector('[data-siblings]')?.addEventListener('click', toSiblings);
  }

  window.Drawer = { person, slot, place, lead, close };
})();
