/* Gallery and index of source images, and the dark full-screen viewer. */
(function () {
  'use strict';
  const ui = window.UI;
  const { esc, words } = ui;
  const W = words.artifacts;
  const viewer = document.getElementById('viewer');
  let mode = 'gallery';
  let current = null;
  let opener = null;

  const all = () => [...ui.data.artifacts].sort(ui.byDate);
  const marked = (text) => esc(text).replace(/\[\[(.+?)\]\]/g, `<span class="unsure" title="${W.unsure}">$1</span>`);

  function render(view) {
    const items = all();
    const body = !items.length
      ? `<p class="empty">${W.none}</p>`
      : mode === 'gallery'
        ? `<div class="gallery">${items.map((a) => `<button type="button" data-artifact="${esc(a.id)}">
            <img loading="lazy" src="${esc(ui.media(a.crop || a.file))}" alt=""><h3>${esc(a.title)}</h3>
            <span class="muted">${esc(ui.date(a.date, a.dateText))}</span></button>`).join('')}</div>`
        : `<table class="index"><thead><tr>${W.columns.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${items.map((a) =>
            `<tr><td><button type="button" data-artifact="${esc(a.id)}">${esc(a.title)}</button></td><td>${esc(ui.date(a.date, a.dateText))}</td><td>${esc(a.reference)}</td></tr>`).join('')}</tbody></table>`;
    view.innerHTML = `<div class="page"><div class="column"><div class="page-head"><h2>${words.nav.artifacts}</h2>
      <span class="segmented" role="group" aria-label="${W.layout}">
        <button type="button" data-mode="gallery" aria-pressed="${mode === 'gallery'}">${W.gallery}</button>
        <button type="button" data-mode="index" aria-pressed="${mode === 'index'}">${W.index}</button></span></div>${body}</div></div>`;
    view.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { mode = b.dataset.mode; render(view); }));
    return {};
  }

  function open(id) {
    const items = all();
    const i = items.findIndex((a) => a.id === id);
    if (i < 0) return;
    if (viewer.hidden) opener = document.activeElement;
    current = id;
    const a = items[i];
    const source = ui.sources.get(a.source);
    const list = (title, html) => (html ? `<h3>${title}</h3>${html}` : '');
    viewer.innerHTML = `<div class="viewer-bar"><span class="count">${i + 1} / ${items.length}</span>
        <button type="button" data-step="-1" ${i === 0 ? 'disabled' : ''}>${W.previous}</button>
        <button type="button" data-step="1" ${i === items.length - 1 ? 'disabled' : ''}>${W.next}</button>
        <button type="button" data-whole aria-pressed="false" ${a.crop ? '' : 'hidden'}>${W.entry}</button>
        <button type="button" data-shut>${words.close}</button></div>
      <div class="stage"><img alt="${esc(a.title)}"></div>
      <div class="caption"><h2>${esc(a.title)}</h2>
        <p>${[ui.date(a.date, a.dateText), a.reference, a.imageNumber && `${/^\d/.test(a.imageNumber) ? `${W.image} ` : ''}${a.imageNumber}`].filter(Boolean).map(esc).join(', ')}</p></div>
      <div class="side">
        ${list(W.brief, a.summary && `<p>${esc(a.summary)}</p>`)}
        ${list(W.facts, a.facts?.length && `<dl>${a.facts.map((f) => `<dt>${esc(f.label)}</dt><dd>${marked(f.value)}</dd>`).join('')}</dl>`)}
        ${list(W.transcription, a.transcription && `<div class="text-pane" lang="${esc(a.language || '')}">${marked(a.transcription)}</div>`)}
        ${list(W.legend, a.legend && `<div class="text-pane">${esc(a.legend)}</div>`)}
        ${list(W.translation, a.translation && `<div class="text-pane">${marked(a.translation)}</div>`)}
        ${list(W.people, a.people?.length && a.people.map((p) => `<p>${ui.personButton(p)}</p>`).join(''))}
        ${list(W.related, ui.thumbs((a.related || []).map((r) => ui.artifacts.get(r)).filter(Boolean)))}
        ${list(words.source, source && ui.sourceBlock(source.id))}
      </div>`;
    viewer.hidden = false;

    const stage = viewer.querySelector('.stage');
    const img = stage.querySelector('img');
    const zoom = panzoom(stage, {
      apply: ({ k, x, y }) => { img.style.transform = `translate(${x}px,${y}px) scale(${k})`; },
      fit() {
        const r = stage.getBoundingClientRect();
        const k = Math.min((r.width - 24) / (img.naturalWidth || 1), (r.height - 24) / (img.naturalHeight || 1));
        return { k, x: (r.width - img.naturalWidth * k) / 2, y: (r.height - img.naturalHeight * k) / 2 };
      },
      min: 0.5,
      max: 12,
    });
    viewerZoom = zoom;
    let entry = false;
    img.onload = () => zoom.reset();
    img.src = ui.media(a.file);

    viewer.querySelector('[data-whole]').addEventListener('click', (e) => {
      entry = !entry;
      e.target.setAttribute('aria-pressed', entry);
      img.src = ui.media(entry ? a.crop : a.file);
    });
    viewer.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => step(Number(b.dataset.step))));
    viewer.querySelector('[data-shut]').addEventListener('click', shut);
    viewer.querySelector('[data-shut]').focus();
  }

  let viewerZoom = null;
  function step(by) {
    const items = all();
    const next = items[items.findIndex((a) => a.id === current) + by];
    if (next) open(next.id);
  }
  function shut() {
    if (viewer.hidden) return false;
    viewer.hidden = true;
    viewerZoom = null;
    opener?.focus?.({ preventScroll: true });
    return true;
  }

  window.Viewer = { open, close: shut, step, isOpen: () => !viewer.hidden, zoom: () => viewerZoom };
  window.Views = window.Views || {};
  window.Views.artifacts = render;
})();
