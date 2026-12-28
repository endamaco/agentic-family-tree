/* The tree with brothers, sisters and cousins: a column per generation, you on the left, the oldest on the right. */
(function (global) {
  'use strict';
  const CARD = { w: 260, h: 48 };     // someone you descend from
  const SMALL = { w: 246, h: 27 };    // a brother, a sister or a cousin
  const MATE = 20;                    // the line that says who the other parent is
  const GAP = 4, FAMILY = 12, APART = 22, GUTTER = 66, HEAD = 46;
  const STRIDE = CARD.w + GUTTER;

  /* Where everything goes. Pure: `at(n)` says who sits in place n (father 2n, mother 2n+1), `siblings(n)` their
     brothers and sisters, `children(sibling, n)` the children of one of those as [{mate, kids}], and `limit` how many
     generations to draw. Brothers and sisters go above a father and below a mother, so that nobody stands between
     a couple; children go one column back, beside their parent. Each branch takes the room its people need, and two
     branches only push each other apart in the generations they share. */
  function layout({ at, siblings, children = () => [], limit = Infinity }) {
    const widen = (reach, g, top, end) => {
      const now = reach.get(g) || [Infinity, -Infinity];
      reach.set(g, [Math.min(now[0], top), Math.max(now[1], end)]);
    };

    /* Somebody in the direct line with their brothers and sisters, before any parent is placed. */
    function group(n, g) {
      const cards = [{ n, g, who: at(n), direct: true, mid: 0, h: CARD.h }];
      const reach = new Map([[g, [-CARD.h / 2, CARD.h / 2]]]);
      const above = n > 1 && n % 2 === 0;
      const rows = [...siblings(n)];
      let edge = CARD.h / 2;
      for (const s of above ? rows.reverse() : rows) {
        const family = children(s, n).flatMap(({ mate, kids }) => [...(mate ? [{ who: mate, mate: true, h: MATE }] : []),
          ...kids.map((who) => ({ who, child: true, h: SMALL.h }))]);
        const tall = family.reduce((sum, c) => sum + c.h + GAP, -GAP);
        const room = Math.max(SMALL.h, tall);
        const start = edge + (family.length ? FAMILY : GAP);
        const mid = (above ? -1 : 1) * (start + room / 2);
        cards.push({ n, g, who: s, sibling: true, mid, h: SMALL.h });
        widen(reach, g, mid - SMALL.h / 2, mid + SMALL.h / 2);
        if (family.length) widen(reach, g - 1, mid - tall / 2, mid + tall / 2);
        family.reduce((y, c) => { cards.push({ ...c, n, g: g - 1, of: s, mid: y + c.h / 2 }); return y + c.h + GAP; }, mid - tall / 2);
        edge = start + room;
      }
      return { cards, reach };
    }

    /* How far down the second must go to clear the first. */
    const clear = (upper, lower) => Math.max(0, ...[...upper].filter(([g]) => lower.has(g))
      .map(([g, [, end]]) => end - lower.get(g)[0] + APART));

    function branch(n, g) {
      if (g >= limit || !at(n)) return null;
      const { cards, reach } = group(n, g);
      const father = branch(2 * n, g + 1), mother = branch(2 * n + 1, g + 1);
      const shift = Math.max(father && mother ? clear(father.reach, mother.reach) / 2 : 0,
        father ? clear(father.reach, reach) : 0, mother ? clear(reach, mother.reach) : 0);
      for (const [part, by] of [[father, -shift], [mother, shift]]) {
        part?.cards.forEach((c) => cards.push({ ...c, mid: c.mid + by }));
        part?.reach.forEach(([top, end], k) => widen(reach, k, top + by, end + by));
      }
      return { cards, reach };
    }

    const { cards: placed, reach } = branch(1, 0);
    const top = Math.min(...[...reach.values()].map((r) => r[0])) - HEAD;
    const generations = [...reach.keys()].sort((a, b) => a - b);
    const left = (g) => (g - generations[0]) * STRIDE;
    const cards = placed.map(({ mid, ...c }) => ({ ...c, w: c.direct ? CARD.w : SMALL.w,
      x: left(c.g) + (c.direct ? 0 : CARD.w - SMALL.w), y: mid - c.h / 2 - top }));

    const lines = [];
    const main = new Map(cards.filter((c) => c.direct).map((c) => [c.n, c]));
    const middle = (c) => c.y + c.h / 2;
    for (const [n, c] of main) {
      const edge = c.x + c.w;
      for (const m of [2 * n, 2 * n + 1]) {
        const parent = main.get(m);
        if (parent) lines.push({ to: m, d: `M${edge} ${middle(c)}H${parent.x - 16}V${middle(parent)}H${parent.x}` });
      }
      const others = cards.filter((s) => s.sibling && s.n === n);
      if (others.length) {
        lines.push({ siblings: n, d: `M${edge} ${middle(c)}h16V${middle(others.at(-1))}${others.map((s) => `M${edge} ${middle(s)}h16`).join('')}` });
      }
      for (const s of others) {
        const kids = cards.filter((k) => k.child && k.n === n && k.of === s.who);
        if (kids.length) {
          lines.push({ children: s.who, d: `M${s.x} ${middle(s)}h-40${kids.map((k) => `M${s.x - 40} ${middle(s)}V${middle(k)}H${k.x + k.w}`).join('')}` });
        }
      }
    }
    const columns = generations.map((g) => ({ g, x: left(g) }));
    return { cards, lines, columns, width: columns.length * STRIDE - GUTTER, height: Math.max(...cards.map((c) => c.y + c.h)) };
  }

  /* "nato nel 1887" or "born in 1887" becomes "n. 1887" or "b. 1887": a small card has room for the years and nothing else. */
  function brief(years, words) {
    const [, about, span] = /(circa |about |c\. )?(\d{4}–\d{4})/.exec(years || '') || [];
    if (span) return `${about ? words.about : ''}${span}`;
    const [, born, year] = /\b(?:(nat[oa] nel|born(?: in)?)|mort[oa] nel|died(?: in)?) (\d{4}(?: \(\?\))?)/.exec(years || '') || [];
    return year ? (born ? words.bornShort(year) : words.diedShort(year)) : '';
  }

  if (typeof module !== 'undefined') { module.exports = { layout, brief, CARD }; return; }

  const ui = global.UI;
  const { esc, kin, words } = ui;
  const W = words.tree;

  function scene(leads, limit) {
    const lead = (n) => (leads ? ui.slots.get(n) : null);
    const known = (id) => ({ id, name: ui.name(ui.people.get(id)).trim(), dates: ui.lifeDates(ui.people.get(id)) });
    const maybe = (s) => ({ lead: s.lead, name: s.name, dates: s.years || '', grade: s.grade });
    return layout({
      limit,
      at(n) {
        const id = kin.atNumber(n), l = lead(n);
        if (id) return { ...known(id), grade: kin.grade(id) };
        return l ? maybe({ ...l.candidate, lead: l.id, grade: l.grade }) : null;
      },
      siblings(n) {
        const id = kin.atNumber(n) || lead(n)?.candidate.id;
        const born = (s) => ui.people.get(s).birth?.date || '9999';
        return [...kin.siblings(id).sort((a, b) => born(a).localeCompare(born(b))).map((s) => ({ ...known(s), grade: kin.grade(s) })),
          ...(leads ? ui.suggestedSiblings(id).map(maybe) : [])];
      },
      // Your own cousins only: those of your parents would push the whole tree apart. They are on their parents' cards.
      children: ({ id }, n) => (id && (n === 2 || n === 3) ? kin.families(id).map(({ mate, kids }) => ({
        mate: mate && known(mate), kids: kids.map((k) => ({ ...known(k), grade: kin.grade(k) })) })) : []),
    });
  }

  function draw({ cards, lines, columns, width, height }, leads) {
    const color = (n) => (n < 2 ? 'none' : n < 4 ? ui.branchColor(2 * n) : ui.branchColor(ui.branchOf(n)));
    const card = ({ n, who, direct, sibling, mate, x, y, w, h }) => {
      const label = who.id ? kin.label(who.id) : ui.gradeName(who.grade);
      if (mate) {
        return `<button type="button" class="kin mate" data-person="${esc(who.id)}" aria-label="${esc(`${who.name}, ${label}`)}"
          style="left:${x}px;top:${y}px;width:${w}px;height:${h}px">${W.with}&nbsp;<strong>${esc(who.name)}</strong></button>`;
      }
      const long = !direct && who.name.length > 25 ? ' long' : ''; // or the name would be cut short
      return `<button type="button" class="kin ${direct ? 'direct' : sibling ? 'minor' : 'minor cousin'}${long} ${(who.grade || 'proven').toLowerCase()} c-${color(n)}" data-n="${n}"
        ${who.id ? `data-person="${esc(who.id)}"` : `data-lead="${esc(who.lead)}"`} aria-label="${esc([who.name, who.dates, label].filter(Boolean).join(', '))}"
        style="left:${x}px;top:${y}px;width:${w}px;height:${h}px"><strong>${esc(who.name)}</strong><span>${esc(!direct && who.lead ? brief(who.dates, words) : who.dates)}</span></button>`;
    };
    const unproven = (l) => leads && l.to && !kin.atNumber(l.to);
    return `<svg width="${width}" height="${height}" aria-hidden="true">${lines.map((l) => `<path class="${l.siblings || l.children ? 'thin' : unproven(l) ? 'maybe' : ''}" d="${l.d}"/>`).join('')}</svg>
      ${columns.map(({ g, x }) => `<h3 style="left:${x}px;width:${CARD.w}px">${W.columns[g] || W.ago(g)}</h3>`).join('')}
      ${cards.map(card).join('')}`;
  }

  /* `state()` gives {leads, generations}; the caller owns those buttons. */
  function render(surface, state) {
    surface.innerHTML = '<div class="world"></div>';
    const world = surface.firstChild;
    let plan;
    const START = 0.46; // below this the names cannot be read, so show the start of the tree instead of all of it
    const zoom = panzoom(surface, {
      apply({ k, x, y }) {
        world.style.transform = `translate(${x}px,${y}px) scale(${k})`;
        surface.classList.toggle('far', k < 0.6);
      },
      fit() {
        const { width: w, height: h } = surface.getBoundingClientRect();
        const all = Math.min((w - 40) / plan.width, (h - 110) / plan.height, 1.15);
        const k = Math.max(all, START);
        const you = plan.cards[0];
        const y = plan.height * k <= h - 90 ? (h - 70 - plan.height * k) / 2 : (h - 50) / 2 - (you.y + you.h / 2) * k;
        return { k, x: plan.width * k <= w - 40 ? (w - plan.width * k) / 2 : 20, y };
      },
      min: 0.15,
      max: 5,
    });
    const cardOf = (id) => world.querySelector(`[data-person="${CSS.escape(id)}"]`);
    const refresh = () => {
      const { leads, generations } = state();
      plan = scene(leads, generations);
      world.innerHTML = draw(plan, leads);
    };
    return {
      zoom,
      show(refit) { refresh(); if (refit) zoom.reset(); },
      has: (id) => Boolean(plan && cardOf(id)),
      focus(id) {
        const el = cardOf(id);
        if (!el) return;
        const { width: w, height: h } = surface.getBoundingClientRect();
        const k = Math.max(zoom.get().k, 0.9);
        const panel = w > 700 ? 430 : 0;
        zoom.to({ k, x: (w - panel) / 2 - (el.offsetLeft + el.offsetWidth / 2) * k, y: h / 2 - (el.offsetTop + el.offsetHeight / 2) * k });
        el.focus({ preventScroll: true });
      },
    };
  }
  global.Relatives = { render };
})(typeof window !== 'undefined' ? window : globalThis);
