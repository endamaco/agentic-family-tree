/* A quiet map drawn from local outlines: no tile server, nothing leaves the machine. */
(function () {
  'use strict';
  const ui = window.UI;
  const { esc, words } = ui;
  const W = words.places;
  const GEO = window.GEO;

  // Web Mercator, in degree-sized units.
  const X = (lon) => lon;
  const Y = (lat) => (-Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 180) / Math.PI;
  const path = (shapes, close) => shapes.map((s) =>
    'M' + s.map(([lon, lat]) => `${X(lon).toFixed(3)} ${Y(lat).toFixed(3)}`).join('L') + (close ? 'Z' : '')).join('');
  /* Which country names suit this zoom: the outlines say from which map scale each one is readable. */
  const namesAt = (k) => {
    const level = Math.log2((k * 360) / 256);
    return (GEO.names || []).filter((c) => (c.from ?? -9) <= level + 0.2 && (c.to ?? 99) >= level - 1);
  };

  function render(view) {
    const dated = ui.data.events.filter((e) => e.date && e.place).map((e) => ui.year(e.date));
    const lo = dated.length ? Math.min(...dated) : null;
    const hi = dated.length ? Math.max(...dated) : null;
    let from = lo, to = hi;

    // A detailed map of one region can sit on top of the coarse one.
    const near = GEO.nearBox && (([w, s, e, n]) => `<rect class="sea" x="${X(w)}" y="${Y(n)}" width="${X(e) - X(w)}" height="${Y(s) - Y(n)}"/>
          <path class="land" d="${path(GEO.near, true)}"/>
          <path class="coast" d="${path(GEO.nearCoast)}"/>`)(GEO.nearBox);
    view.innerHTML = `<svg class="atlas" aria-label="${W.map}">
        <g class="base">
          <path class="land" d="${path(GEO.wide, true)}"/>
          <path class="coast" d="${path(GEO.wideCoast)}"/>
          ${near || ''}
          <path class="lake" d="${path(GEO.lakes, true)}"/>
          <path class="river" d="${path(GEO.rivers || [])}"/>
          <path class="region" d="${path(GEO.regions || [])}"/>
          <path class="border" d="${path(GEO.borders)}"/>
        </g><g class="names"></g><g class="pins"></g></svg>
      ${dated.length && lo !== hi ? `<div class="pill years"><span id="from-label">${from}</span>
        <input type="range" id="from" min="${lo}" max="${hi}" value="${lo}" aria-label="${esc(W.from)}">
        <input type="range" id="to" min="${lo}" max="${hi}" value="${hi}" aria-label="${esc(W.to)}">
        <span id="to-label">${to}</span></div>` : ''}
      <p class="map-note">${W.credit}</p>`;

    const svg = view.querySelector('svg');
    const eventsAt = (id) => ui.data.events.filter((ev) => ev.place === id
      && (!ev.date || from === null || (ui.year(ev.date) >= from && ui.year(ev.date) <= to)));

    function pins(t) {
      const filtered = from !== null && (from > lo || to < hi);
      const items = ui.data.places
        .map((p) => ({ p, count: eventsAt(p.id).length, x: t.x + t.k * X(p.lon), y: t.y + t.k * Y(p.lat) }))
        .filter((i) => !filtered || i.count)
        .sort((a, b) => b.count - a.count);
      const clusters = [];
      items.forEach((i) => {
        const near = clusters.find((c) => Math.hypot(c.x - i.x, c.y - i.y) < 48);
        if (near) near.items.push(i);
        else clusters.push({ x: i.x, y: i.y, items: [i] });
      });
      svg.querySelector('.pins').innerHTML = clusters.map((c, index) => {
        const total = c.items.reduce((sum, i) => sum + i.count, 0);
        const many = c.items.length > 1;
        const label = many ? W.several(c.items.length) : c.items[0].p.name;
        const number = total || (many ? c.items.length : '');
        // A label would run into a marker just to the right, so it goes on the left there.
        const left = c.x > innerWidth - 180 || clusters.some((o) => o !== c && o.x > c.x && o.x - c.x < 170 && Math.abs(o.y - c.y) < 26);
        const name = many ? '' : `<text class="name" x="${left ? -20 : 20}" y="6" style="text-anchor:${left ? 'end' : 'start'}">${esc(c.items[0].p.name)}</text>`;
        return `<g class="pin ${total ? '' : 'tosearch'}" tabindex="0" role="button" data-cluster="${index}"
          aria-label="${esc(W.pin(label, total))}" transform="translate(${c.x.toFixed(1)} ${c.y.toFixed(1)})">
          <circle r="${many ? 17 : 14}"/><text>${number}</text>${name}</g>`;
      }).join('');
      svg.clusters = clusters;
      svg.querySelector('.names').innerHTML = namesAt(t.k).map(({ lon, lat, ...name }) =>
        `<text class="geo-name" x="${(t.x + t.k * X(lon)).toFixed(1)}" y="${(t.y + t.k * Y(lat)).toFixed(1)}">${esc(name[words.code] || name.en)}</text>`).join('');
    }

    const frame = (points, pad, minSpan) => {
      const { width, height } = svg.getBoundingClientRect();
      const xs = points.map((p) => X(p.lon)), ys = points.map((p) => Y(p.lat));
      const spanX = Math.max(Math.max(...xs) - Math.min(...xs), minSpan);
      const spanY = Math.max(Math.max(...ys) - Math.min(...ys), minSpan * 0.7);
      const k = Math.min((width - pad) / spanX, (height - pad) / spanY);
      return { k, x: width / 2 - (k * (Math.min(...xs) + Math.max(...xs))) / 2, y: height / 2 - (k * (Math.min(...ys) + Math.max(...ys))) / 2 };
    };

    const zoom = panzoom(svg, {
      apply(t) {
        svg.querySelector('.base').setAttribute('transform', `translate(${t.x} ${t.y}) scale(${t.k})`);
        pins(t);
      },
      // With no places yet, the whole world. The map of the world is too coarse to start closer than 12 degrees.
      fit: () => frame(ui.data.places.length ? ui.data.places : [{ lat: 70, lon: -150 }, { lat: -45, lon: 160 }], 160, near ? 3 : 12),
      min: 0.25,
      max: 60,
    });
    zoom.reset();

    const open = (target) => {
      const g = target.closest('.pin');
      if (!g) return;
      const c = svg.clusters[g.dataset.cluster];
      if (c.items.length === 1) return Drawer.place(c.items[0].p.id);
      zoom.to(frame(c.items.map((i) => i.p), 260, 0.25));
    };
    svg.addEventListener('click', (ev) => open(ev.target));
    svg.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); open(ev.target); }
    });

    view.querySelectorAll('.years input').forEach((input) => input.addEventListener('input', () => {
      const a = Number(view.querySelector('#from').value), b = Number(view.querySelector('#to').value);
      from = Math.min(a, b);
      to = Math.max(a, b);
      view.querySelector('#from-label').textContent = from;
      view.querySelector('#to-label').textContent = to;
      pins(zoom.get());
    }));

    return { zoom, refit: () => zoom.reset() };
  }

  window.Views = window.Views || {};
  window.Views.places = render;
})();
