// The tree with brothers, sisters and cousins: where every card goes. Run: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const relatives = require('../site/js/relatives.js');
const en = require('../site/js/lang/en.js');
const it = require('../site/js/lang/it.js');
const { layout, CARD } = relatives;
const brief = (years) => relatives.brief(years, it);

/* A family written as {place: [ancestor, ...brothers and sisters]}. */
const plan = (family, limit) => layout({
  at: (n) => family[n]?.[0] || null,
  siblings: (n) => (family[n] || []).slice(1),
  children: (who) => cousins[who] || [],
  limit,
});
/* The children of an uncle or an aunt, by their other parent. */
const cousins = {
  'uncle 1': [{ mate: 'Gwen', kids: ['cousin 1', 'cousin 2', 'cousin 3'] }],
  'uncle 3': [{ mate: 'Rose', kids: ['cousin 4', 'cousin 5'] }, { mate: 'Ann', kids: ['cousin 6'] }],
  aunt: [{ mate: null, kids: ['cousin 7', 'cousin 8'] }],
};
const family = {
  1: ['me', 'brother', 'sister'],
  2: ['dad', 'uncle 1', 'uncle 2', 'uncle 3', 'uncle 4'], 3: ['mum', 'aunt'],
  4: ['dad’s dad'], 5: ['dad’s mum', 'great-aunt 1', 'great-aunt 2'], 6: ['mum’s dad', 'great-uncle'], 7: ['mum’s mum'],
  14: ['far one', ...Array.from({ length: 11 }, (_, i) => `far ${i}`)], 15: ['far two'],
};
const card = (p, who) => p.cards.find((c) => c.who === who);
const middle = (c) => c.y + c.h / 2;

test('everyone gets one card: ancestors, their brothers and sisters, and the cousins with both parents', () => {
  const shown = plan(family).cards.map((c) => c.who).sort();
  const extra = Object.values(cousins).flat().flatMap(({ mate, kids }) => (mate ? [mate, ...kids] : kids));
  assert.deepEqual(shown, [...Object.values(family).flat(), ...extra].sort());
});

test('no two cards touch', () => {
  const { cards } = plan(family);
  cards.forEach((a, i) => cards.slice(i + 1).forEach((b) => {
    const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
    assert.ok(apart, `${a.who} and ${b.who}`);
  }));
});

test('each generation is a column, with nobody between a father and a mother', () => {
  const p = plan(family);
  assert.ok(card(p, 'me').x < card(p, 'dad').x && card(p, 'dad').x < card(p, 'dad’s dad').x);
  assert.equal(card(p, 'dad').x, card(p, 'mum').x);
  assert.equal(card(p, 'dad').h, CARD.h);
  ['uncle 1', 'uncle 2', 'uncle 3', 'uncle 4', 'dad', 'mum', 'aunt'].reduce((above, who) => {
    if (above) assert.ok(card(p, who).y >= above.y + above.h, `${who} comes after ${above.who}`);
    assert.equal(card(p, who).x + card(p, who).w, card(p, 'dad').x + card(p, 'dad').w);
    return card(p, who);
  }, null);
  assert.ok(card(p, 'brother').y > card(p, 'me').y && card(p, 'sister').y > card(p, 'brother').y);
});

test('a couple is centred on their child, and one parent alone is level with the child', () => {
  const p = plan(family);
  assert.equal(middle(card(p, 'me')), (middle(card(p, 'dad')) + middle(card(p, 'mum'))) / 2);
  const alone = plan({ 1: ['me'], 3: ['mum'] });
  assert.equal(middle(card(alone, 'me')), middle(card(alone, 'mum')));
});

test('only the generations asked for are drawn', () => {
  const p = plan(family, 2);
  assert.deepEqual(p.columns.map((c) => c.g), [0, 1]);
  assert.ok(!card(p, 'dad’s dad'));
});

test('a line runs from every child to each parent, and one bracket holds the brothers and sisters', () => {
  const p = plan(family);
  const up = p.lines.filter((l) => l.to);
  assert.deepEqual(up.map((l) => l.to).sort((a, b) => a - b), [2, 3, 4, 5, 6, 7, 14, 15]);
  assert.deepEqual(p.lines.filter((l) => l.siblings).map((l) => l.siblings).sort((a, b) => a - b), [1, 2, 3, 5, 6, 14]);
});

test('everything fits inside the size given', () => {
  const p = plan(family);
  p.cards.forEach((c) => assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= p.width && c.y + c.h <= p.height, c.who));
});

test('beside a brother or sister there is room for the years only', () => {
  assert.equal(brief('nato nel 1881'), 'n. 1881');
  assert.equal(brief('nata nel 1842'), 'n. 1842');
  assert.equal(brief('morta nel 1941'), 'm. 1941');
  assert.equal(brief('circa 1890–1895'), 'ca. 1890–1895');
  assert.equal(brief('1830–1834'), '1830–1834');
  assert.equal(brief('nato nel 1681 (?)'), 'n. 1681 (?)');
  assert.equal(brief('figli nel 1865 e nel 1869'), '');
  assert.equal(brief(undefined), '');
});

test('cousins stand in your own column, beside the uncle or aunt they are children of', () => {
  const p = plan(family);
  const right = (c) => c.x + c.w;
  Object.entries(cousins).forEach(([uncle, families]) => {
    const kids = families.flatMap((f) => f.kids).map((who) => card(p, who));
    kids.forEach((c) => assert.equal(right(c), right(card(p, 'me')), c.who));
    const block = families.flatMap((f) => [f.mate, ...f.kids]).filter(Boolean).map((who) => card(p, who));
    const top = Math.min(...block.map((c) => c.y)), end = Math.max(...block.map((c) => c.y + c.h));
    assert.ok(Math.abs((top + end) / 2 - middle(card(p, uncle))) < 1, `${uncle} is level with the middle of the children`);
  });
  assert.ok(card(p, 'cousin 6').y < card(p, 'me').y && card(p, 'cousin 7').y > card(p, 'sister').y, 'one side above you, the other below');
});

test('children are listed under their other parent', () => {
  const p = plan(family);
  const order = ['Gwen', 'cousin 1', 'cousin 2', 'cousin 3', 'Rose', 'cousin 4', 'cousin 5', 'Ann', 'cousin 6'];
  assert.deepEqual([...order].sort((a, b) => card(p, a).y - card(p, b).y), order);
  assert.ok(card(p, 'Rose').mate && !card(p, 'cousin 4').mate);
  assert.deepEqual(p.lines.filter((l) => l.children).map((l) => l.children).sort(), ['aunt', 'uncle 1', 'uncle 3']);
});

test('the same in English', () => {
  assert.equal(relatives.brief('born in 1881', en), 'b. 1881');
  assert.equal(relatives.brief('died 1941', en), 'd. 1941');
  assert.equal(relatives.brief('about 1890–1895', en), 'c. 1890–1895');
  assert.equal(relatives.brief('children in 1865', en), '');
});
