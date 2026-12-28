/* Drag, wheel and pinch for an element; reports a {k, x, y} transform. */
(function () {
  'use strict';
  window.panzoom = function (surface, { apply, fit, min = 0.2, max = 30 }) {
    let t = { k: 1, x: 0, y: 0 };
    let frame = 0;
    const pointers = new Map();
    let moved = 0;

    const clampK = (k, base) => Math.min(Math.max(k, base * min), base * max);
    let base = 1;
    const set = (next) => { t = next; apply(t); };
    const local = (e) => { const r = surface.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const zoomed = (factor, px, py, from = t) => {
      const k = clampK(from.k * factor, base);
      const f = k / from.k;
      return { k, x: px - (px - from.x) * f, y: py - (py - from.y) * f };
    };

    function glide(to, ms = 260) {
      cancelAnimationFrame(frame);
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return set(to);
      const from = t, start = performance.now();
      const step = (now) => {
        const p = Math.min((now - start) / ms, 1), e = 1 - (1 - p) ** 3;
        set({ k: from.k + (to.k - from.k) * e, x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e });
        if (p < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    }

    surface.addEventListener('wheel', (e) => {
      e.preventDefault();
      cancelAnimationFrame(frame);
      set(zoomed(Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0016)), ...local(e)));
    }, { passive: false });

    surface.addEventListener('pointerdown', (e) => {
      cancelAnimationFrame(frame);
      pointers.set(e.pointerId, local(e));
      if (pointers.size === 1) moved = 0;
    });
    surface.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId)) return;
      const before = [...pointers.values()];
      const was = pointers.get(e.pointerId), now = local(e);
      pointers.set(e.pointerId, now);
      moved += Math.hypot(now[0] - was[0], now[1] - was[1]);
      if (moved > 4) { surface.setPointerCapture(e.pointerId); surface.classList.add('dragging'); }
      if (pointers.size === 1) {
        set({ k: t.k, x: t.x + now[0] - was[0], y: t.y + now[1] - was[1] });
      } else {
        const after = [...pointers.values()];
        const span = (p) => Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) || 1;
        set(zoomed(span(after) / span(before), (after[0][0] + after[1][0]) / 2, (after[0][1] + after[1][1]) / 2));
      }
    });
    const lift = (e) => { pointers.delete(e.pointerId); surface.classList.remove('dragging'); };
    surface.addEventListener('pointerup', lift);
    surface.addEventListener('pointercancel', lift);
    // A drag must not count as a click on whatever is underneath.
    surface.addEventListener('click', (e) => { if (moved > 4) { e.stopPropagation(); e.preventDefault(); } }, true);

    const api = {
      reset(animate) {
        const to = fit();
        base = to.k;
        animate ? glide(to) : set(to);
      },
      by(factor) {
        const r = surface.getBoundingClientRect();
        glide(zoomed(factor, r.width / 2, r.height / 2));
      },
      to: (next) => glide({ ...next, k: clampK(next.k, base) }),
      get: () => t,
    };
    return api;
  };
})();
