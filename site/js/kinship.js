/* How everyone relates to the root person. Pure; used by the app and by tests. */
(function (global) {
  'use strict';
  const inNode = typeof module !== 'undefined';
  const LANGS = inNode ? { en: require('./lang/en.js'), it: require('./lang/it.js') } : global.LANG;
  const wordsFor = (data) => LANGS[data.config?.language || 'en'].kin;

  /* `words` is the `kin` part of a language file. */
  function kinship(data, rootId, words = wordsFor(data)) {
    const people = new Map(data.people.map((p) => [p.id, p]));
    const parents = new Map();
    data.links.forEach((l) => {
      if (!parents.has(l.child)) parents.set(l.child, {});
      parents.get(l.child)[l.role] = l.parent;
    });
    const parentsOf = (id) => [parents.get(id)?.father, parents.get(id)?.mother].filter(Boolean);

    // Every ancestor of `id` (itself included) with the shortest number of generations up.
    function upFrom(id) {
      const found = new Map([[id, 0]]);
      let level = [id];
      for (let depth = 1; level.length; depth++) {
        level = level.flatMap(parentsOf).filter((p) => !found.has(p));
        level.forEach((p) => found.set(p, depth));
      }
      return found;
    }

    // Ahnentafel: root is 1, a father is 2n, a mother is 2n+1.
    const numbers = new Map();
    const queue = [[rootId, 1]];
    while (queue.length) {
      const [id, n] = queue.shift();
      if (numbers.has(id)) continue; // cousins marrying: keep the nearest place
      numbers.set(id, n);
      const p = parents.get(id) || {};
      if (p.father) queue.push([p.father, 2 * n]);
      if (p.mother) queue.push([p.mother, 2 * n + 1]);
    }
    const generation = (n) => Math.floor(Math.log2(n));
    const rootUp = upFrom(rootId);

    // Your ancestor `g` generations up on the way to `common`.
    function via(g, common) {
      const id = [...rootUp].find(([a, up]) => up === g && upFrom(a).has(common))?.[0];
      return { g, sex: people.get(id)?.sex };
    }

    function label(id) {
      const person = people.get(id) || {};
      if (numbers.has(id)) {
        const n = numbers.get(id), g = generation(n);
        return words.direct(g, person.sex, g > 0 && Boolean((n >> (g - 1)) & 1));
      }
      const theirUp = upFrom(id);
      let best = null;
      for (const [a, up] of rootUp) {
        if (!theirUp.has(a)) continue;
        const down = theirUp.get(a);
        if (!best || up + down < best.up + best.down) best = { up, down, common: a };
      }
      if (!best) { // somebody who married in: say whose parent they are
        const down = data.links.filter((l) => l.parent === id);
        const names = down.map((l) => people.get(l.child)?.given || '?');
        return names.length ? words.married(down[0].role, names) : words.unrelated;
      }
      const { up, down, common } = best;
      return words.relative({ up, down, sex: person.sex, via: (g) => via(g, common) });
    }

    function branches(id) {
      let level = [id];
      const seen = new Set(level);
      while (level.length) { // walk up to the nearest direct ancestor
        const hits = level.filter((p) => numbers.has(p));
        if (hits.length) {
          const out = new Set();
          hits.forEach((p) => {
            const n = numbers.get(p);
            const g = generation(n);
            if (g === 0) [4, 5, 6, 7].forEach((b) => out.add(b));
            else if (g === 1) [2 * n, 2 * n + 1].forEach((b) => out.add(b));
            else out.add(n >> (g - 2));
          });
          return [...out].sort();
        }
        level = level.flatMap(parentsOf).filter((p) => !seen.has(p));
        level.forEach((p) => seen.add(p));
      }
      return [];
    }

    // Unproven ancestors to draw in empty places, each above a person or above another suggestion.
    function leadSlots(leads) {
      const at = new Map(numbers);
      const open = leads.filter((l) => l.grade === 'Possible' && l.candidate);
      const slots = new Map();
      const taken = new Set(numbers.values());
      for (let placed = true; placed;) {
        placed = false;
        for (const l of open) {
          const child = at.get(l.candidate.child);
          if (child == null) continue;
          const n = 2 * child + (l.candidate.role === 'mother' ? 1 : 0);
          if (slots.has(n) || taken.has(n)) continue;
          slots.set(n, l);
          if (l.candidate.id) at.set(l.candidate.id, n);
          placed = true;
        }
      }
      return slots;
    }

    // The line that goes furthest back, one couple per generation: for lines too long to draw in the fan.
    function longestLine(slots) {
      const deepest = [...numbers.values(), ...slots.keys()].reduce((a, b) =>
        (generation(b) > generation(a) || (generation(b) === generation(a) && b < a) ? b : a), 1);
      const rows = [];
      for (let n = deepest; n > 1; n >>= 1) rows.unshift({ couple: [n - (n % 2), n - (n % 2) + 1], through: n });
      return rows;
    }

    /* Where each place sits in a fan that has to hold very long lines: a fraction of the half circle,
       shared out by how much is known above, not halved at every generation. */
    function fanSpans(slots) {
      const known = new Set([...numbers.values(), ...slots.keys()]);
      const EMPTY = 0.35; // the unknown partner of a known parent
      const weights = new Map();
      const weigh = (n) => {
        if (!known.has(n)) return EMPTY;
        if (!weights.has(n)) {
          weights.set(n, known.has(2 * n) || known.has(2 * n + 1) ? weigh(2 * n) + weigh(2 * n + 1) : 1);
        }
        return weights.get(n);
      };
      const spans = new Map();
      const place = (n, from, to) => {
        spans.set(n, [from, to]);
        if (!known.has(2 * n) && !known.has(2 * n + 1)) return;
        let share = weigh(2 * n) / (weigh(2 * n) + weigh(2 * n + 1));
        if (n < 4) share = Math.min(0.75, Math.max(0.25, share)); // keep every grandparent readable
        const mid = from + (to - from) * share;
        place(2 * n, from, mid);
        place(2 * n + 1, mid, to);
      };
      place(1, 0, 1);
      return spans;
    }

    const atNumber = (n) => [...numbers].find(([, v]) => v === n)?.[0] || null;

    /* The steps from the root up to place `n`, each with the grade of the link below it, and the weakest of them.
       Between equals the nearest to the root counts: everything further up depends on it.
       A living person knows their own parents first-hand, so that step is never the weak one. */
    const STRENGTH = { Possible: 1, Probable: 2, Proven: 3 };
    function chain(n, slots) {
      const steps = [];
      for (let x = n; x >= 1; x >>= 1) {
        const id = atNumber(x);
        const lead = id ? undefined : slots.get(x);
        if (!id && !lead) return null;
        const link = id && x > 1 ? data.links.find((l) => l.parent === id && l.child === atNumber(x >> 1)) : undefined;
        steps.unshift({ n: x, id, lead, link, grade: (link || lead)?.grade });
      }
      if (!steps.length) return null;
      const doubtful = steps.filter((s, i) => i && s.grade !== 'Proven' && people.get(steps[i - 1].id)?.living !== true);
      const weakest = doubtful.reduce((a, b) => (a && STRENGTH[a.grade] <= STRENGTH[b.grade] ? a : b), null);
      return { steps, weakest };
    }

    /* What is still missing, by the person it is missing about, nearest first: their own details, or their parents.
       `now` means the person is in the tree; above a suggested ancestor a question has to wait. */
    function openPlaces(slots, openSlots) {
      const wanted = new Map(openSlots.map((s) => [s.number, s.record]));
      const found = new Map();
      const about = (n) => {
        if (!found.has(n)) found.set(n, { n, now: Boolean(atNumber(n)), record: null, parents: [] });
        return found.get(n);
      };
      wanted.forEach((record, n) => { if (atNumber(n)) about(n).record = record; });
      [...new Set([...wanted.keys(), ...slots.keys()])].filter((n) => !atNumber(n)).sort((a, b) => a - b).forEach((n) => {
        const lead = slots.get(n);
        const record = wanted.get(n) || lead.toSettle;
        if (lead || found.get(n >> 1)?.record !== record) about(n >> 1).parents.push({ n, record, lead });
      });
      return [...found.values()].filter((q) => q.record || q.parents.length).sort((a, b) => a.n - b.n);
    }

    const siblings = (id) => {
      const mine = new Set(parentsOf(id));
      return [...new Set(data.links.filter((l) => mine.has(l.parent) && l.child !== id).map((l) => l.child))];
    };

    /* The children of somebody, grouped by the other parent: [{mate, kids}]. */
    const families = (id) => {
      const by = new Map();
      data.links.filter((l) => l.parent === id).forEach(({ child }) => {
        const mate = parentsOf(child).find((p) => p !== id) || null;
        if (!by.has(mate)) by.set(mate, []);
        by.get(mate).push(child);
      });
      return [...by].map(([mate, kids]) => ({ mate, kids }));
    };

    /* Where somebody is drawn: their own place, or that of the ancestor they stand beside. Brothers and sisters are
       drawn for every ancestor, children and those who married in only for your uncles and aunts. */
    const place = (id) => {
      const near = (x) => numbers.get(x) ?? siblings(x).map((s) => numbers.get(s)).filter(Boolean).sort((a, b) => a - b)[0];
      const uncle = (x) => [near(x)].find((n) => n === 2 || n === 3);
      const all = (list) => list.map(uncle).find(Boolean);
      return near(id) ?? all(parentsOf(id)) ?? all(families(id).flatMap(({ kids }) => kids).flatMap(parentsOf)) ?? null;
    };

    /* How sure someone's place in the tree is. An ancestor: the link to the child below them.
       Anybody else: the weaker of the links to their parents. */
    const grade = (id) => {
      const below = numbers.has(id) && atNumber(numbers.get(id) >> 1);
      return data.links.filter((l) => (numbers.has(id) ? l.parent === id && l.child === below : l.child === id))
        .map((l) => l.grade).sort((a, b) => STRENGTH[a] - STRENGTH[b])[0];
    };

    return {
      fanSpans,
      grade,
      families,
      place,
      label,
      branches,
      leadSlots,
      longestLine,
      number: (id) => numbers.get(id) ?? null,
      parents: (id) => parents.get(id) || {},
      siblings,
      depth: () => Math.max(...[...numbers.values()].map(generation), 0),
      atNumber,
      chain,
      openPlaces,
    };
  }

  if (inNode) module.exports = { kinship };
  else global.Kinship = { kinship };
})(typeof window !== 'undefined' ? window : globalThis);
