// Open every view of dist/family-archive.html, on desktop and phone sizes, and save a picture of each.
// Fails if the page throws an error, asks the network for anything, a view cannot be opened, the menu does not fit,
// or a name is cut short in the tree with brothers, sisters and cousins.
// Run: node tools/screenshots.js [output folder]     (needs Playwright; about 20 seconds)
const { chromium } = require('playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const page = 'file://' + path.resolve(__dirname, '../dist/family-archive.html');
const out = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'family-archive-screenshots'));
const desktop = { width: 1500, height: 1100 };
const phone = { width: 390, height: 800 };

const view = (p, id) => p.locator(`.switcher [data-view="${id}"]`).click();
const shape = (p, id) => p.locator(`[data-mode="${id}"]`).click();
/* Whatever the archive has: a view with nothing to click is skipped, so a new archive passes too. */
const some = async (p, selector) => {
  const all = p.locator(selector);
  if (!(await all.count())) return false;
  await all.last().click();
  return true;
};

const views = [
  ['tree', desktop, async () => {}],
  ['person', desktop, (p) => some(p, '.seg[data-person]')],
  ['person-family', desktop, async (p) => { await some(p, '.seg[data-person]'); await some(p, '[data-tab="family"]'); }],
  ['person-notes', desktop, async (p) => { await some(p, '.seg[data-person]'); await some(p, '[data-tab="notes"]'); }],
  ['empty-place', desktop, (p) => some(p, '.seg[data-slot]')],
  ['column', desktop, (p) => shape(p, 'line')],
  ['siblings', desktop, (p) => shape(p, 'siblings')],
  ['siblings-all', desktop, async (p) => { await shape(p, 'siblings'); await p.locator('[data-generations]').last().click(); }],
  ['siblings-laptop', { width: 1366, height: 768 }, (p) => shape(p, 'siblings')],
  ['siblings-cousin', desktop, async (p) => { await shape(p, 'siblings'); if (await some(p, '.kin.cousin[data-person]')) await p.locator('[data-show-in-tree]').click(); }],
  ['chain', desktop, async (p) => { if (await some(p, '.seg[data-lead]')) await some(p, '.chain summary'); }],
  ['questions', desktop, (p) => view(p, 'questions')],
  ['documents', desktop, (p) => view(p, 'artifacts')],
  ['document', desktop, async (p) => { await view(p, 'artifacts'); await some(p, '.gallery [data-artifact]'); }],
  ['timeline', desktop, (p) => view(p, 'timeline')],
  ['places', desktop, (p) => view(p, 'places')],
  ['place', desktop, async (p) => { await view(p, 'places'); await some(p, '.pin'); }],
  ['story', desktop, (p) => view(p, 'summary')],
  ['search', desktop, async (p) => { await p.locator('#search-open').click(); await p.locator('#search-input').fill('a'); }],
  ['phone-tree', phone, async () => {}],
  ['small-phone', { width: 360, height: 740 }, async () => {}],
  ['phone-column', phone, (p) => shape(p, 'line')],
  ['phone-siblings', phone, (p) => shape(p, 'siblings')],
  ['phone-questions', phone, (p) => view(p, 'questions')],
  ['phone-document', phone, async (p) => {
    await view(p, 'artifacts');
    if (await some(p, '.gallery [data-artifact]')) await p.locator('.viewer .stage img').evaluate((img) => img.decode());
  }],
  ['phone-story', phone, async (p) => {
    await view(p, 'summary');
    const box = await p.locator('.essay').boundingBox();
    if (box.x < 0 || box.x + box.width > phone.width) throw new Error(`the story runs off the screen: from ${box.x} to ${box.x + box.width}`);
  }],
];

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const problems = [];
  const check = async ([name, viewport, open]) => {
    const p = await browser.newPage({ viewport });
    p.setDefaultTimeout(8000);
    p.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
    p.on('request', (r) => { if (!/^(file|data|blob):/.test(r.url())) problems.push(`${name}: network request ${r.url()}`); });
    try {
      await p.goto(page);
      await p.waitForTimeout(600);
      await open(p);
      await p.waitForTimeout(500);
      const cut = await p.$$eval('.switcher button, .viewer-bar button', (all) => all.filter((b) => {
        const box = b.getBoundingClientRect();
        return box.left < 0 || box.right > innerWidth;
      }).map((b) => b.textContent));
      if (cut.length) problems.push(`${name}: off the screen: ${cut.join(', ')}`);
      const short = await p.$$eval('.kin strong', (all) => all.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.textContent));
      if (short.length) problems.push(`${name}: names cut short: ${short.join(', ')}`);
      await p.screenshot({ path: path.join(out, `${name}.png`) });
    } catch (e) {
      problems.push(`${name}: ${e.message.split('\n')[0]}`);
    }
    await p.close();
  };
  // A big archive weighs many MB: opened all together on a slow computer, every view runs out of time. So three at a time.
  const waiting = [...views];
  await Promise.all(Array.from({ length: 3 }, async () => { while (waiting.length) await check(waiting.shift()); }));
  await browser.close();
  console.log(`${views.length} views saved in ${out}`);
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
})();
