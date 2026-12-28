/* The family as an essay, with numbered footnotes back to the sources. */
(function () {
  'use strict';
  const ui = window.UI;
  const { esc, words } = ui;
  const W = words.summary;

  function article() {
    const { summary, leads } = ui.data;
    const cited = [];
    const note = (id) => {
      let n = cited.indexOf(id) + 1;
      if (!n) n = cited.push(id);
      return `<sup><a href="#note-${n}" data-jump="note-${n}">${n}</a></sup>`;
    };
    const rich = (t) => esc(t).replace(/\[\^([^\]]+)\]/g, (_, id) => note(id));
    const block = (b) => {
      if (b.type === 'h') return `<h4>${rich(b.text)}</h4>`;
      if (b.type === 'quote') return `<blockquote>${rich(b.text)}</blockquote>`;
      if (b.type === 'figure') {
        const a = ui.artifacts.get(b.artifact);
        return `<figure><img src="${esc(ui.media(a.crop || a.file))}" alt="${esc(a.title)}"><figcaption>${rich(b.caption || a.title)}</figcaption></figure>`;
      }
      return `<p>${rich(b.text)}</p>`;
    };
    const sections = summary.sections.map((s) => ({ id: s.id, title: s.title, html: s.blocks.map(block).join('') }));
    if (leads.length) {
      sections.push({ id: 'leads', title: W.unproven, html: leads.map((l) => `<div class="lead-item">${ui.grade(l.grade)}
        <p>${esc(l.claim)}${(l.sources || []).map(note).join('')}</p><p class="muted">${words.drawer.caution} ${esc(l.caution)}</p>
        <p class="muted">${esc(words.settledBy(l.toSettle))}</p></div>`).join('') });
    }
    if (cited.length) {
      sections.push({ id: 'sources', title: W.sources, html: `<ol class="notes">${cited.map((id, i) => `<li id="note-${i + 1}">${ui.sourceBlock(id)}</li>`).join('')}</ol>` });
    }
    return { title: summary.title, sections };
  }

  function standalone(a) {
    const body = a.sections.map((s) => `<h2>${esc(s.title)}</h2>${s.html}`).join('');
    return `<!doctype html><html lang="${words.code}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <meta name="robots" content="noindex"><title>${esc(a.title)}</title><style>
      body{max-width:40em;margin:40px auto;padding:0 20px;font:19px/1.6 Garamond,'EB Garamond',serif;background:#faf7f0;color:#2b2620}
      img{max-width:100%}.grade{font:12px sans-serif;border:1px solid;border-radius:9px;padding:0 6px}.muted,.source-ref{color:#6b6357;font-size:15px}
      .notes{font:14px/1.5 sans-serif;overflow-wrap:anywhere}</style></head><body><h1>${esc(a.title)}</h1>${body}</body></html>`;
  }

  function render(view) {
    const a = article();
    view.innerHTML = `<div class="page"><div class="book">
      <nav class="rail" aria-label="${W.chapters}">${a.sections.map((s) => `<button type="button" data-jump="sec-${esc(s.id)}">${esc(s.title)}</button>`).join('')}</nav>
      <article class="essay"><h2>${esc(a.title)}</h2>
        <div class="actions"><button type="button" class="button" id="download">${W.download}</button><button type="button" class="button" id="print">${W.print}</button></div>
        ${a.sections.map((s) => `<section id="sec-${esc(s.id)}"><h3>${esc(s.title)}</h3>${s.html}</section>`).join('')}
      </article></div></div>`;
    const page = view.querySelector('.page');
    view.addEventListener('click', jump);
    function jump(e) {
      const t = e.target.closest('[data-jump]');
      if (!t) return;
      e.preventDefault();
      view.querySelector('#' + CSS.escape(t.dataset.jump))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    const mark = () => {
      const current = [...view.querySelectorAll('section')].filter((s) => s.getBoundingClientRect().top < page.clientHeight * 0.4).at(-1)
        || view.querySelector('section');
      view.querySelectorAll('.rail button').forEach((b) => b.setAttribute('aria-current', b.dataset.jump === current?.id));
    };
    page.addEventListener('scroll', mark, { passive: true });
    mark();
    view.querySelector('#download').addEventListener('click', () => {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([standalone(a)], { type: 'text/html' }));
      link.download = W.file;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    });
    view.querySelector('#print').addEventListener('click', () => window.print());
    return { leave: () => view.removeEventListener('click', jump) };
  }

  window.Views = window.Views || {};
  window.Views.summary = render;
})();
