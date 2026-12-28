/* The family in time order. */
(function () {
  'use strict';
  const ui = window.UI;
  const { esc, words } = ui;
  const W = words.timeline;
  let mode = 'stories';

  function card(e) {
    const artifacts = (e.artifacts || []).map((a) => ui.artifacts.get(a)).filter(Boolean);
    const place = ui.places.get(e.place)?.name;
    return `<article class="tale ${e.type === 'context' ? 'context' : ''}">
      ${ui.thumbs(artifacts.slice(0, 1))}
      <div><h3>${esc(e.title)}</h3>
        <p class="muted">${[e.type === 'context' ? W.context : '', ui.date(e.date, e.dateText), place].filter(Boolean).map(esc).join(', ')} ${e.type === 'context' ? '' : ui.grade(e.grade)}</p>
        ${e.text ? `<p>${esc(e.text)}</p>` : ''}
        <div class="chips">${(e.people || []).map((id) => `<button type="button" class="${ui.colorClass(id)}" data-person="${esc(id)}"><span class="dot"></span>${esc(ui.name(ui.people.get(id)))}</button>`).join('')}</div>
        ${(e.sources || []).map((s) => `<p class="source-ref">${words.source}: ${ui.sourceLine(s)}</p>`).join('')}
      </div></article>`;
  }

  function render(view) {
    const events = ui.data.events.filter((e) => mode === 'all' || e.story).sort(ui.byDate);
    const years = new Map();
    events.forEach((e) => {
      const y = ui.year(e.date) || W.undated;
      years.set(y, [...(years.get(y) || []), e]);
    });
    const body = events.length
      ? [...years].map(([y, list]) => `<section class="era"><h3 class="year">${y}</h3><div>${list.map(card).join('')}</div></section>`).join('')
      : `<p class="empty">${W.none}</p>`;
    view.innerHTML = `<div class="page"><div class="column"><div class="page-head"><h2>${words.nav.timeline}</h2>
      <span class="segmented" role="group" aria-label="${W.which}">
        <button type="button" data-mode="stories" aria-pressed="${mode === 'stories'}">${W.main}</button>
        <button type="button" data-mode="all" aria-pressed="${mode === 'all'}">${W.all}</button></span></div>${body}</div></div>`;
    view.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { mode = b.dataset.mode; render(view); }));
    return {};
  }

  window.Views = window.Views || {};
  window.Views.timeline = render;
})();
