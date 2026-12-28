/* The tree: a half-circle fan with one ring per generation, the tree with brothers, sisters and cousins, and the longest line. */
(function () {
  'use strict';
  const ui = window.UI;
  const { esc, kin, words } = ui;
  const W = words.tree;
  const NS = 'http://www.w3.org/2000/svg';
  const RADII = [0, 100, 205, 320, 460, 610, 760, 900, 1040, 1180, 1320];
  const MAX = 9;
  let generations = Math.min(Math.max(kin.depth() + 2, 4), MAX);
  let showLeads = true;
  let spans = null; // set while every generation is shown
  const deepest = () => kin.longestLine(kin.leadSlots(ui.data.leads)).length + 1;
  const radius = (g) => RADII[g] ?? RADII[RADII.length - 1] + (g - RADII.length + 1) * 140;
  let mode = 'fan';

  const polar = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
  const P = (r, a) => polar(r, a).map((v) => v.toFixed(2)).join(' ');
  const sector = (r0, r1, a0, a1) =>
    `M${P(r1, a0)}A${r1} ${r1} 0 0 1 ${P(r1, a1)}L${P(r0, a1)}A${r0} ${r0} 0 0 0 ${P(r0, a0)}Z`;
  const arc = (r, a0, a1) => `M${P(r, a0)}A${r} ${r} 0 0 1 ${P(r, a1)}`;

  function segment(n) {
    const g = Math.floor(Math.log2(n));
    const count = 2 ** g;
    const [from, to] = spans ? spans.get(n) : [(n - count) / count, (n - count + 1) / count];
    return { n, g, r0: radius(g), r1: radius(g + 1), a0: Math.PI * (1 + from), a1: Math.PI * (1 + to) };
  }

  function text(content, x, y, size, cls, rotate) {
    const turn = rotate == null ? '' : ` transform="rotate(${rotate.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)})"`;
    return `<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" font-size="${size.toFixed(2)}" data-size="${size.toFixed(2)}" class="${cls || ''}"${turn}>${esc(content)}</text>`;
  }

  /* Labels curve along the arc for close generations and run along the spoke further out. */
  const curved = (seg) => seg.g === 1 || (seg.g === 2 && seg.a1 - seg.a0 > 0.6);

  function labels(seg, lines) {
    const mid = (seg.a0 + seg.a1) / 2;
    const rm = (seg.r0 + seg.r1) / 2;
    if (curved(seg)) {
      const step = seg.g === 1 ? 24 : 20;
      let r = rm + ((lines.length - 1) * step) / 2;
      return lines.map((line, i) => {
        const id = `arc-${seg.n}-${i}`;
        const size = line.cls ? 12 : seg.g === 1 ? 23 : 19;
        const radius = r - size * 0.32;
        r -= step;
        const fit = (radius * (seg.a1 - seg.a0) - 14) / (line.text.length * size * 0.46);
        const s = size * Math.min(1, fit);
        return `<path id="${id}" d="${arc(radius, seg.a0, seg.a1)}" fill="none"/>
          <text font-size="${s.toFixed(2)}" data-size="${s.toFixed(2)}" class="${line.cls || ''}"><textPath href="#${id}" startOffset="50%">${esc(line.text)}</textPath></text>`;
      }).join('');
    }
    const width = rm * (seg.a1 - seg.a0);
    const room = seg.r1 - seg.r0 - 12;
    let shown = lines;
    if (width < 46) shown = [{ text: lines.filter((l) => !l.cls).map((l) => l.text).join(' ') }, ...lines.filter((l) => l.cls)];
    if (width < 30) shown = shown.slice(0, 1);
    const longest = Math.max(...shown.map((l) => l.text.length));
    const size = Math.min(17, width / (shown.length * 1.2), room / (longest * 0.44));
    const degrees = (mid * 180) / Math.PI;
    const left = Math.cos(mid) < -1e-6;
    const rotate = left ? degrees + 180 : degrees;
    const [ux, uy] = polar(1, (rotate * Math.PI) / 180);
    const [cx, cy] = polar(rm, mid);
    return shown.map((line, i) => {
      const off = (i - (shown.length - 1) / 2) * size * 1.15 + size * 0.32;
      return text(line.text, cx - uy * off, cy + ux * off, line.cls ? size * 0.78 : size, line.cls, rotate);
    }).join('');
  }

  function fills(seg, colors) {
    const each = (seg.a1 - seg.a0) / colors.length;
    return colors.map((c, i) =>
      `<path class="c-${c}" fill="var(--tint)" d="${sector(seg.r0, seg.r1, seg.a0 + i * each, seg.a0 + (i + 1) * each)}"/>`).join('');
  }

  /* Brothers and sisters as dots along the outer edge: solid when they are in the tree, hollow for leads. */
  const siblingCount = (id, leads = showLeads) => {
    const known = kin.siblings(id).length;
    return { known, total: known + (leads ? ui.suggestedSiblings(id).length : 0) };
  };
  // A wide place has room for the dots next to the name; in a narrow one the name gives way.
  const beside = (seg, total) => !curved(seg) && seg.r1 * (seg.a1 - seg.a0) > 2 * (total * 10 + 40);
  function dots(seg, { known, total }) {
    const r = seg.r1 - 11;
    const step = Math.min(10, (r * (seg.a1 - seg.a0) - 10) / total);
    const start = (seg.a0 + seg.a1) / 2 - ((total - 1) * step) / (2 * r) - (beside(seg, total) ? (total * step + 60) / (2 * r) : 0);
    return Array.from({ length: total }, (_, i) => {
      const [x, y] = polar(r, start + (i * step) / r);
      return `<circle class="sibling${i < known ? '' : ' maybe'}" cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${Math.min(3, step * 0.36).toFixed(2)}"/>`;
    }).join('');
  }
  const withDots = (seg, count, lines) => (count.total
    ? labels(beside(seg, count.total) ? seg : { ...seg, r1: seg.r1 - 16 }, lines) + dots(seg, count) : labels(seg, lines));
  const siblingWords = ({ total }) => (total ? `, ${W.siblingWords(total)}` : '');

  function linkGrade(n) {
    if (n === 1) return 'root';
    const child = kin.atNumber(n >> 1);
    const role = n & 1 ? 'mother' : 'father';
    return ui.data.links.find((l) => l.child === child && l.role === role)?.grade;
  }

  function group(seg, cls, label, attrs, inner) {
    const d = sector(seg.r0, seg.r1, seg.a0, seg.a1);
    return `<g class="seg ${cls}" tabindex="0" role="button" aria-label="${esc(label)}" ${attrs}>${inner}
      <path class="shade" d="${d}"/><path class="edge" d="${sector(seg.r0 + 3, seg.r1 - 3, seg.a0 + 3 / (seg.r0 + 40), seg.a1 - 3 / (seg.r0 + 40))}"/></g>`;
  }

  function filled(n, id) {
    const p = ui.people.get(id);
    const seg = segment(n);
    const colors = ui.branchList(id).map((b) => b.color);
    const grade = linkGrade(n);
    const dates = ui.lifeDates(p);
    const lines = [{ text: p.given }, { text: p.surname }];
    if (curved(seg)) lines.splice(0, 2, { text: ui.name(p) });
    if (dates) lines.push({ text: dates, cls: 'dates' });
    const shape = `<path class="shape" fill="none" d="${sector(seg.r0, seg.r1, seg.a0, seg.a1)}"/>`;
    const count = siblingCount(id);
    return group(seg, (grade || '').toLowerCase(), `${ui.name(p)}, ${kin.label(id)}${siblingWords(count)}`, `data-person="${esc(id)}" data-n="${n}"`,
      fills(seg, colors.length ? colors : ['none']) + shape + withDots(seg, count, lines));
  }

  function empty(n) {
    const seg = segment(n);
    const inner = `<path class="shape" d="${sector(seg.r0, seg.r1, seg.a0, seg.a1)}"/>`
      + (seg.g <= 3 ? labels(seg, [{ text: W.unknownSmall, cls: 'hint' }]) : '');
    return group(seg, 'unknown', W.unknownAt(ui.slotName(n)), `data-slot="${n}" data-n="${n}"`, inner);
  }

  function leadSlot(n, lead) {
    const seg = segment(n);
    const color = ui.branchColor(n >> Math.max(seg.g - 2, 0));
    const d = sector(seg.r0, seg.r1, seg.a0, seg.a1);
    const count = siblingCount(lead.candidate.id);
    const inner = `<path class="shape c-${color}" fill="url(#hatch-${color})" d="${d}"/>`
      + withDots(seg, count, [{ text: lead.candidate.name }, { text: ui.gradeName(lead.grade).toLowerCase(), cls: 'dates' }]);
    return group(seg, 'lead', `${W.leadNamed(lead.candidate.name)}${siblingWords(count)}`, `data-lead="${esc(lead.id)}" data-n="${n}"`, inner);
  }

  /* The longest line as a column, oldest at the top: every generation stays readable. */
  function column() {
    const slots = kin.leadSlots(ui.data.leads);
    const card = (n, through) => {
      const on = n === through ? ' on' : '';
      const g = Math.floor(Math.log2(n));
      const id = kin.atNumber(n);
      const lead = slots.get(n);
      const body = (title, dates, grade, who) => `<strong>${esc(title)}</strong><span>${esc(dates)}</span><span>${esc(ui.gradeName(grade))}${siblingWords(siblingCount(who, true))}</span>`;
      if (id) {
        const p = ui.people.get(id), grade = linkGrade(n) || '';
        return `<button type="button" class="card ${grade.toLowerCase()} ${ui.colorClass(id)}${on}" data-person="${esc(id)}">${body(ui.name(p), ui.lifeDates(p), grade, id)}</button>`;
      }
      if (lead) {
        return `<button type="button" class="card possible c-${ui.branchColor(n >> Math.max(g - 2, 0))}${on}" data-lead="${esc(lead.id)}">${body(lead.candidate.name, lead.candidate.years || '', lead.grade, lead.candidate.id)}</button>`;
      }
      return `<span class="card unknown${on}">${W.unknown}</span>`;
    };
    const rows = kin.longestLine(slots).reverse();
    const root = ui.people.get(ui.data.config.rootPerson);
    const step = (g) => `<span class="step" title="${W.generation(g)}">${g}</span>`;
    return `<div class="column narrow"><h2>${W.longest(rows.length + 1)}</h2><ol class="line">
      ${rows.map((r) => `<li>${step(Math.floor(Math.log2(r.through)) + 1)}${card(r.couple[0], r.through)}${card(r.couple[1], r.through)}</li>`).join('')}
      <li>${step(1)}<button type="button" class="card you on" data-person="${esc(root.id)}"><strong>${esc(ui.name(root))}</strong><span>${words.you}</span></button></li>
    </ol></div>`;
  }

  function draw() {
    const parts = [];
    const root = ui.people.get(ui.data.config.rootPerson);
    const colors = ui.data.config.branches.map((b) => b.color);
    const disc = colors.map((c, i) => {
      const a0 = Math.PI + (i * Math.PI) / 4, a1 = a0 + Math.PI / 4;
      return `<path class="c-${c}" fill="var(--tint)" d="M0 0L${P(RADII[1], a0)}A${RADII[1]} ${RADII[1]} 0 0 1 ${P(RADII[1], a1)}Z"/>`;
    }).join('');
    parts.push(`<g class="seg proven" tabindex="0" role="button" aria-label="${esc(ui.name(root))}, ${words.you}" data-person="${esc(root.id)}" data-n="1">${disc}
      <path class="shape" fill="none" d="M${-RADII[1]} 0A${RADII[1]} ${RADII[1]} 0 0 1 ${RADII[1]} 0Z"/>
      <path class="shade" d="M${-RADII[1]} 0A${RADII[1]} ${RADII[1]} 0 0 1 ${RADII[1]} 0Z"/>
      ${text(root.given, 0, -38, 27)}${text(root.surname, 0, -13, 21)}</g>`);

    const suggested = showLeads ? kin.leadSlots(ui.data.leads) : new Map();
    // Past nine generations only the places around known people are drawn: there are thousands otherwise.
    spans = generations > MAX ? kin.fanSpans(suggested) : null;
    const places = spans ? [...spans.keys()].filter((n) => n > 1).sort((a, b) => a - b)
      : Array.from({ length: 2 ** generations - 2 }, (_, i) => i + 2);
    for (const n of places) {
      const id = kin.atNumber(n);
      if (id) { parts.push(filled(n, id)); continue; }
      const lead = suggested.get(n);
      parts.push(lead ? leadSlot(n, lead) : empty(n));
    }
    const patterns = [...colors, 'none'].map((c) =>
      `<pattern id="hatch-${c}" class="c-${c}" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="9" height="9" fill="var(--leaf)"/><rect width="3.5" height="9" fill="var(--tint)"/></pattern>`).join('');
    return `<defs>${patterns}</defs><g class="world">${parts.join('')}</g>`;
  }

  function render(view) {
    const deep = deepest();
    view.innerHTML = `<svg class="fan" xmlns="${NS}" aria-label="${W.fanLabel}"></svg>
      <div class="relatives" aria-label="${W.relativesLabel}"></div>
      <div class="page line-page" hidden></div>
      <div class="tree-tools">
        <span class="segmented modes" role="group" aria-label="${W.shapes}">
          <button type="button" data-mode="fan">${W.fan}</button>
          <button type="button" data-mode="siblings">${W.siblings}</button>
          <button type="button" data-mode="line">${W.line}</button></span>
        <div data-for="fan siblings">${W.generations} <span class="segmented" role="group" aria-label="${W.generationsShown}">${Array.from({ length: MAX - 2 }, (_, i) => i + 3)
          .concat(deep > MAX ? [deep] : [])
          .map((g) => `<button type="button" data-generations="${g}" aria-pressed="${g === generations}">${g > MAX ? W.all(g) : g}</button>`).join('')}</span></div>
        <label data-for="fan siblings"><input type="checkbox" id="leads" ${showLeads ? 'checked' : ''}> ${W.showLeads}</label>
        <ul class="legend" data-for="fan siblings" aria-label="${W.legend}">
          <li><span class="swatch proven"></span>${words.grades.Proven}</li><li><span class="swatch probable"></span>${words.grades.Probable}</li>
          <li><span class="swatch lead"></span>${W.lead}</li><li data-for="fan"><span class="swatch unknown"></span>${W.unknown}</li>
          <li data-for="siblings"><span class="swatch direct"></span>${W.direct}</li><li data-for="siblings"><span class="swatch minor"></span>${W.sibling}</li><li data-for="siblings"><span class="swatch minor cousin"></span>${W.cousin}</li>
          <li data-for="fan"><span class="swatch siblings"><i></i><i></i><i></i></span>${W.siblingDots}</li>
        </ul>
      </div>`;
    const svg = view.querySelector('svg');
    svg.innerHTML = draw();
    const world = () => svg.querySelector('.world');

    const detail = (k) => svg.querySelectorAll('text[data-size]').forEach((t) => {
      const px = t.dataset.size * k;
      t.style.display = px < (t.classList.contains('dates') || t.classList.contains('hint') ? 7 : 5.5) ? 'none' : '';
    });
    let lastK = 0;
    const zoom = panzoom(svg, {
      apply({ k, x, y }) {
        world().setAttribute('transform', `translate(${x} ${y}) scale(${k})`);
        if (k !== lastK) { detail(k); lastK = k; }
      },
      fit() {
        const { width: w, height: h } = svg.getBoundingClientRect();
        const phone = w < 761;
        const R = radius(generations);
        const side = phone ? 10 : 240, top = phone ? 190 : 80, bottom = phone ? 130 : 90;
        const k = Math.max(Math.min((w - 2 * side) / (2 * R), (h - top - bottom) / R), 0.05);
        return { k, x: w / 2, y: top + (h - top - bottom + R * k) / 2 };
      },
      min: 0.7,
      max: 40,
    });
    zoom.reset();
    const relatives = Relatives.render(view.querySelector('.relatives'), () => ({ leads: showLeads, generations }));
    const zooms = { fan: zoom, siblings: relatives.zoom };

    const redraw = (refit) => {
      if (mode === 'siblings') { relatives.show(refit); return; }
      svg.innerHTML = draw();
      lastK = 0;
      refit ? zoom.reset() : (world().setAttribute('transform', `translate(${zoom.get().x} ${zoom.get().y}) scale(${zoom.get().k})`), detail(zoom.get().k));
    };
    view.querySelectorAll('[data-generations]').forEach((b) => b.addEventListener('click', () => {
      generations = Number(b.dataset.generations);
      view.querySelectorAll('[data-generations]').forEach((o) => o.setAttribute('aria-pressed', o === b));
      redraw(true);
    }));
    view.querySelector('#leads').addEventListener('change', (e) => { showLeads = e.target.checked; redraw(mode === 'siblings'); });

    const open = (target) => {
      const s = target.closest('.seg');
      if (!s) return;
      if (s.dataset.person) Drawer.person(s.dataset.person);
      else if (s.dataset.lead) Drawer.lead(s.dataset.lead);
      else Drawer.slot(Number(s.dataset.slot));
    };
    svg.addEventListener('click', (e) => open(e.target));
    svg.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(e.target); }
    });

    const page = view.querySelector('.line-page');
    const shape = (next) => {
      mode = next;
      const line = mode === 'line';
      if (line && !page.innerHTML) page.innerHTML = column();
      page.hidden = !line;
      svg.style.display = mode === 'fan' ? '' : 'none';
      view.querySelector('.relatives').hidden = mode !== 'siblings';
      view.querySelectorAll('[data-for]').forEach((el) => { el.hidden = !el.dataset.for.split(' ').includes(mode); });
      view.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === mode));
      document.querySelectorAll('#zoomer [data-zoom]:not([data-zoom=full])').forEach((b) => { b.hidden = line; });
      if (line) page.scrollTop = 0;
      else redraw(true);
    };
    view.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => shape(b.dataset.mode)));
    shape(mode);

    return {
      get zoom() { return zooms[mode] || null; },
      refit: () => zooms[mode]?.reset(),
      focus(id) {
        // Brothers, sisters and cousins have a place of their own only in the tree that shows them.
        const n = kin.place(id);
        if (!n) return;
        if (!kin.number(id) || mode === 'line') shape(kin.number(id) ? 'fan' : 'siblings');
        const g = Math.floor(Math.log2(n));
        if (g + 1 > generations) {
          generations = g + 1 > MAX ? deepest() : g + 1;
          view.querySelectorAll('[data-generations]').forEach((b) => b.setAttribute('aria-pressed', Number(b.dataset.generations) === generations));
          redraw(true);
        }
        if (mode === 'siblings') { relatives.focus(id); return; }
        const seg = segment(n);
        const [x, y] = seg.g === 0 ? [0, -RADII[1] / 2] : polar((seg.r0 + seg.r1) / 2, (seg.a0 + seg.a1) / 2);
        const { width: w, height: h } = svg.getBoundingClientRect();
        const k = Math.min(Math.max(zoom.get().k, 190 / (seg.r1 - seg.r0)), 4);
        const panel = w > 900 ? 430 : 0;
        zoom.to({ k, x: (w - panel) / 2 - x * k, y: h / 2 - y * k });
        svg.querySelector(`[data-n="${n}"]`)?.focus({ preventScroll: true });
      },
    };
  }

  window.Views = window.Views || {};
  window.Views.tree = render;
})();
