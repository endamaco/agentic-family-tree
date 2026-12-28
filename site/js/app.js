/* Views, pills, search and keys. */
(function () {
  'use strict';
  const ui = window.UI;
  const { esc, words } = ui;
  const $ = (id) => document.getElementById(id);
  const view = $('view');
  let active = {};
  let name = '';

  // The page is written once; its words come from the language of the archive.
  document.documentElement.lang = words.code;
  const word = (path) => path.split('.').reduce((o, k) => o[k], words);
  document.querySelectorAll('[data-word]').forEach((el) => { el.textContent = word(el.dataset.word); });
  document.querySelectorAll('[data-label]').forEach((el) => el.setAttribute('aria-label', word(el.dataset.label)));
  $('search-input').placeholder = words.search.hint;
  $('title').textContent = ui.data.config.title;
  document.title = ui.data.config.title;
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  $('search-key').textContent = mac ? '⌘K' : 'Ctrl K';

  function show(next) {
    if (!window.Views[next]) next = 'tree';
    active.leave?.();
    name = next;
    Drawer.close();
    view.innerHTML = '';
    active = window.Views[next](view) || {};
    document.querySelectorAll('.switcher button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === next));
    $('zoomer').querySelectorAll('[data-zoom]:not([data-zoom=full])').forEach((b) => { b.hidden = !active.zoom; });
    try { history.replaceState(null, '', '#' + next); } catch { /* some viewers forbid it */ }
  }

  document.querySelectorAll('.switcher button').forEach((b) => b.addEventListener('click', () => show(b.dataset.view)));
  $('zoomer').addEventListener('click', (e) => {
    const kind = e.target.closest('[data-zoom]')?.dataset.zoom;
    if (kind === 'full') {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen?.();
    } else if (kind === 'fit') active.zoom?.reset(true);
    else if (kind) active.zoom?.by(kind === 'in' ? 1.5 : 1 / 1.5);
  });

  // Anything that names a person or an image opens it, wherever it sits.
  document.addEventListener('click', (e) => {
    if (e.target.closest('.seg, .pin')) return;
    const person = e.target.closest('[data-person]');
    const artifact = e.target.closest('[data-artifact]');
    const lead = e.target.closest('[data-lead]');
    const jump = e.target.closest('[data-show-in-tree]');
    if (e.target.closest('[data-close]')) Drawer.close();
    else if (artifact) Viewer.open(artifact.dataset.artifact);
    else if (jump) {
      const id = jump.dataset.showInTree;
      if (name !== 'tree') show('tree');
      Drawer.person(id);
      active.focus(id);
    } else if (lead) Drawer.lead(lead.dataset.lead);
    else if (person) {
      Viewer.close();
      Drawer.person(person.dataset.person);
    }
  });

  /* search */
  const fold = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const index = [
    ...ui.data.people.map((p) => ({ label: ui.name(p), kind: ui.kin.label(p.id), words: `${ui.name(p)} ${p.nickname || ''} ${(p.aka || []).join(' ')}`, go: () => Drawer.person(p.id) })),
    ...ui.data.places.map((p) => ({ label: p.name, kind: words.search.place, words: `${p.name} ${p.region || ''}`, go: () => { show('places'); Drawer.place(p.id); } })),
    ...ui.data.artifacts.map((a) => ({ label: a.title, kind: words.search.artifact, words: `${a.title} ${a.reference} ${a.transcription || ''}`, go: () => Viewer.open(a.id) })),
    ...ui.data.events.map((e) => ({ label: e.title, kind: ui.date(e.date, e.dateText) || words.search.event, words: `${e.title} ${e.text || ''}`, go: () => show('timeline') })),
    ...ui.data.leads.map((l) => ({ label: l.claim, kind: words.search.lead, words: l.claim, go: () => Drawer.lead(l.id) })),
  ];
  let hits = [], selected = 0;
  const input = $('search-input');
  function results() {
    const words = fold(input.value).split(/\s+/).filter(Boolean);
    hits = index.filter((i) => words.every((w) => fold(i.words).includes(w))).slice(0, 30);
    selected = Math.min(selected, Math.max(hits.length - 1, 0));
    $('search-results').innerHTML = hits.length
      ? hits.map((h, i) => `<li><button type="button" data-hit="${i}" aria-selected="${i === selected}"><span>${esc(h.label)}</span><span class="muted">${esc(h.kind)}</span></button></li>`).join('')
      : `<li class="muted" style="padding:8px 14px">${esc(words.search.none)}</li>`;
    $('search-results').querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }
  let beforeSearch = null;
  function openSearch() { beforeSearch = document.activeElement; $('search').hidden = false; input.value = ''; selected = 0; results(); input.focus(); }
  function closeSearch() {
    if ($('search').hidden) return false;
    $('search').hidden = true;
    beforeSearch?.focus?.({ preventScroll: true });
    return true;
  }
  function choose(i) { const h = hits[i]; if (!h) return; closeSearch(); Viewer.close(); h.go(); }
  $('search-open').addEventListener('click', openSearch);
  input.addEventListener('input', () => { selected = 0; results(); });
  $('search').addEventListener('click', (e) => {
    e.stopPropagation();
    const hit = e.target.closest('[data-hit]');
    if (hit) choose(Number(hit.dataset.hit));
    else if (e.target === $('search')) closeSearch();
  });

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); return; }
    if (!$('search').hidden) {
      if (e.key === 'ArrowDown') { selected = Math.min(selected + 1, hits.length - 1); results(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { selected = Math.max(selected - 1, 0); results(); e.preventDefault(); }
      else if (e.key === 'Enter') { e.preventDefault(); choose(selected); } // or Enter would also press the panel's Close
      else if (e.key === 'Escape') closeSearch();
      return;
    }
    if (e.key === 'Escape') { if (!Viewer.close()) Drawer.close(); }
    else if (Viewer.isOpen() && e.key === 'ArrowRight') Viewer.step(1);
    else if (Viewer.isOpen() && e.key === 'ArrowLeft') Viewer.step(-1);
  });

  let resizing = 0;
  addEventListener('resize', () => { clearTimeout(resizing); resizing = setTimeout(() => active.refit?.(), 150); });
  addEventListener('hashchange', () => { const h = location.hash.slice(1); if (h && h !== name && window.Views[h]) show(h); });

  // In the single file the pictures are written after the program, so wait for them before the first view.
  const start = () => show(location.hash.slice(1) || 'tree');
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
