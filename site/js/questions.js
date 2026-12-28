/* What is still open, branch by branch, and the document that would close it. Nothing is written here:
   it all comes from the empty places of the last research round and from the leads. */
(function () {
  'use strict';
  const ui = window.UI;
  const { esc, kin, words } = ui;
  const W = words.questions;

  const MISSING = /^$|\(\?\)/; // a surname not known, or only guessed
  const person = (p) => (MISSING.test(p.surname) ? p.given : ui.name(p));
  const called = (n) => (kin.atNumber(n) ? person(ui.people.get(kin.atNumber(n))) : ui.slots.get(n)?.candidate.name);
  const isMother = (n) => n % 2 === 1;

  function title(q) {
    if (q.record) return W.whoWas(called(q.n), isMother(q.n), called(q.n >> 1));
    if (q.parents.length === 2) return W.parents(called(q.n));
    return W.parent(isMother(q.parents[0].n), called(q.n));
  }

  function question(q) {
    const id = kin.atNumber(q.n);
    const lead = ui.slots.get(q.n);
    const years = id ? ui.lifeDates(ui.people.get(id)) : lead.candidate.years;
    const records = [...new Set([q.record, ...q.parents.map((p) => p.record)].filter(Boolean))];
    const named = q.parents.filter((p) => p.lead);
    return `<li class="question"><h4>${esc(title(q))}</h4>
      ${years ? `<p class="muted">${esc(called(q.n))}: ${esc(years)}</p>` : ''}
      <p class="muted">${W.lookFor}</p>
      ${records.map((r) => `<p>${esc(r)}</p>`).join('')}
      ${named.length ? `<p class="muted">${W.named(named.length)}</p>${named.map((p) => ui.leadButton(p.lead, p.n, p.lead.candidate.years)).join('')}` : ''}
      <button type="button" class="button" ${id ? `data-person="${esc(id)}"` : `data-lead="${esc(lead.id)}"`}>${W.open}</button></li>`;
  }

  const idea = (l) => `<li>${ui.grade(l.grade)}<p>${esc(l.claim)}</p><p class="muted">${esc(words.settledBy(l.toSettle))}</p>
    <button type="button" class="button" data-lead="${esc(l.id)}">${W.openLead}</button></li>`;

  /* The branch of a lead that suggests no parent: from the people it is about, or whose brothers it lists. */
  function branchOfLead(l) {
    const person = (l.people || []).map((id) => kin.branches(id)[0]).find(Boolean);
    return person || ui.branchOf(ui.placeOf(ui.data.leads.find((x) => x.candidate?.id === l.siblings?.of)?.id) || 0);
  }

  const folded = (label, items) => (items.length ? `<details><summary>${label}</summary><ul class="rows">${items.join('')}</ul></details>` : '');

  function render(view) {
    const open = kin.openPlaces(ui.slots, ui.data.research.rounds.at(-1)?.openSlots || []);
    const ideas = ui.data.leads.filter((l) => !l.candidate && l.grade !== 'Disproven');
    const branchList = ui.data.config.branches || [];
    const branches = branchList.map((b) => b.ahnentafel);
    const section = (name, color, belongs) => {
      const mine = open.filter((q) => belongs(ui.branchOf(q.n)));
      const now = mine.filter((q) => q.now), later = mine.filter((q) => !q.now);
      const others = ideas.filter((l) => belongs(branchOfLead(l)));
      return mine.length || others.length ? `<section class="branch c-${color}"><h3><span class="dot"></span>${esc(name)}</h3>
        <ul class="questions">${now.map(question).join('')}</ul>
        ${folded(W.later(later.length), later.map(question))}
        ${folded(W.others(others.length), others.map(idea))}</section>` : '';
    };
    const sections = branchList.map((b) => section(b.name, b.color, (n) => n === b.ahnentafel)).join('') + section(W.other, 'none', (n) => !branches.includes(n));
    view.innerHTML = `<div class="page"><div class="column"><div class="page-head"><h2>${W.title}</h2>
      <p class="muted">${W.intro}</p></div>
      ${sections || `<p class="empty">${W.none}</p>`}</div></div>`;
    return {};
  }

  window.Views = window.Views || {};
  window.Views.questions = render;
})();
