// node --test tests/design-golden.test.mjs — the Design studio's golden pages (12 Dec 2026): every template, filled from
// three made-up notes, with no kit and with a made-up kit, printed in headless Chromium with the shipped typefaces and
// measured by the page's own checks. Any problem the checks find fails the test: a template must come out clean before
// any AI writes a word into it. The shipped typefaces must load (the font check), every kind must print its pages, and
// the colour discipline holds (the accent on a few things a page, never on headings or table heads).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { SHELL } from './test-browser.mjs';

const require = createRequire(import.meta.url);
const root = path.join(import.meta.dirname, '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-golden-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let D;

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, 'src/shared/design-doc.ts'))};\nexport * from ${JSON.stringify(path.join(root, 'src/shared/design-templates.ts'))};\nexport { fillFromNote } from ${JSON.stringify(path.join(root, 'src/shared/design-fill.ts'))};\nexport { brandContent } from ${JSON.stringify(path.join(root, 'src/shared/brand-document.ts'))};\n`);
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'dg.mjs'), format: 'esm' }, logLevel: 'silent' });
  D = await import(pathToFileURL(path.join(work, 'dg.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

// Three made-up notes: an orchard co-op's season, a swimming club's pool proposal, a makerspace's open day.
const NOTES = [
  `---
figures:
  - value: 1,240 t
    label: Apples picked
  - value: $2.1m
    label: Sales
  - value: 64
    label: Growers
---
# Orchard co-op season review

The Ridgeline Orchard Co-op packs and sells apples for 64 family growers. This review covers the season from February to May.

## The harvest

Growers picked 1,240 tonnes, the largest crop in six years. Warm nights in March brought the late varieties on early, so picking ran in two waves instead of one.

- Gala and Fuji made up two thirds of the crop.
- Hail in April cost three orchards about a fifth of their fruit.
- The new picking bins cut bruising on the late varieties.

## Sales

| Channel | Tonnes | Sales |
|---|---|---|
| Supermarkets | 820 | $1,310,000 |
| Farmers markets | 140 | $390,000 |
| Juice and cider | 280 | $400,000 |

Farmers markets paid the best price per tonne for the third year running.

## The packing shed

The second grading line ran all season and kept the queue at the shed under a day. Two packers trained as line leads.

## Next season

- Order netting for the three hail-hit orchards by August.
- Add a fourth farmers market stall from October.
- Review the juice contract before it ends in December.
`,
  `---
figures:
  - value: $340,000
    label: Cover cost
  - value: 9 months
    label: Swimming season added
---
# A cover for the Kingfisher Swim Club pool

The Kingfisher Swim Club trains 210 swimmers in the council's outdoor pool, which closes from May to September. We propose a removable cover so the club can train all year.

## The ask

Approve $340,000 from the facilities fund for a removable pool cover and heat pump, to be installed before next May.

## Why it matters

Swimmers lose fitness over the four closed months and a third of our juniors do not come back in spring. The nearest indoor pool is 40 minutes away and its lanes are full.

## Options

| Option | Cost | Season |
|---|---|---|
| Do nothing | $0 | 8 months |
| Hire indoor lanes | $96,000 a year | 12 months |
| Removable cover | $340,000 | 12 months |

## Risks

Heating costs depend on power prices. The supplier quotes $28,000 a year at today's rates.

## Next steps

- Council vote on the facilities fund in March.
- Order the cover in April.
- Install in time for the May closure.
`,
  `---
figures:
  - value: 600
    label: Visitors
  - value: 48
    label: Membership trials
---
# Makerspace open day

The Foundry Lane Makerspace held its first open day on a Saturday in spring, for neighbours, schools and local businesses.

## Who came

About 600 people came through the doors, twice what we planned for. Families stayed longest at the laser cutter and the bike repair bench.

- 48 people signed up for a membership trial.
- Three schools asked about holiday workshops.
- Two local businesses offered to sponsor tools.

## What worked

Volunteers ran short demonstrations every half hour, which kept the rooms moving. The free soldering class filled in ten minutes.

## What to change

The entry queue ran down the street for the first hour. Signs inside were hard to read and people missed the upstairs rooms.

| Room | Visitors | Favourite |
|---|---|---|
| Wood shop | 240 | Laser cutter |
| Electronics | 180 | Soldering class |
| Bike bench | 120 | Tyre repair |

## Next time

- Book a second door volunteer for the first hour.
- Print bigger signs for the stairs and upstairs rooms.
- Plan the next open day for autumn.
`,
];

const KIT = { name: 'Copperline', logos: {}, colours: [{ name: 'Teal', hex: '#0d5c63', use: 'Headings' }, { name: 'Copper', hex: '#c06b32' }], fonts: [] };
const FAIL = ['over', 'overlap', 'block', 'count', 'narrow', 'small', 'empty', 'widow', 'lines', 'measure', 'sizes', 'accent', 'figsize', 'trim', 'font', 'contrast'];

async function startBrowser() {
  const port = await new Promise((resolve) => {
    const s = net.createServer(() => {});
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
  });
  const child = spawn(SHELL, ['--headless', '--no-sandbox', '--disable-gpu', '--allow-file-access-from-files', `--remote-debugging-port=${port}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  let target;
  for (let i = 0; i < 100 && !target; i++) {
    await sleep(150);
    try {
      target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((x) => x.type === 'page');
    } catch {}
  }
  if (!target) throw new Error('the browser opened no page');
  const WebSocket = require('ws');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let id = 1;
  const pending = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(typeof m.data === 'string' ? m.data : m.data.toString());
    if (d.id && pending.has(d.id)) {
      pending.get(d.id)(d);
      pending.delete(d.id);
    }
  };
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const i = id++;
      pending.set(i, resolve);
      ws.send(JSON.stringify({ id: i, method, params }));
    });
  const ev = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.result?.value;
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1180, height: 1130, deviceScaleFactor: 1, mobile: false });
  return { send, ev, close: () => { try { ws.close(); } catch {} try { child.kill('SIGKILL'); } catch {} } };
}

test('every template × three made-up notes × two kits prints clean in Chromium', { skip: !existsSync(SHELL) && 'no headless Chromium', timeout: 240_000 }, async () => {
  const app = await startBrowser();
  const fonts = { sans: pathToFileURL(path.join(root, 'resources/design-fonts/geist-latin.woff2')).href, serif: pathToFileURL(path.join(root, 'resources/design-fonts/source-serif-4-latin.woff2')).href };
  const found = [];
  try {
    for (const [ni, text] of NOTES.entries()) {
      const title = /^# (.+)$/m.exec(text)[1];
      const content = D.brandContent({ title, text, url: () => '' });
      for (const kind of D.DESIGN_KINDS) {
        const fill = D.fillFromNote(kind, content);
        for (const variant of D.VARIANTS[kind.id]) {
          for (const kit of [null, KIT]) {
            const theme = D.designTheme(kit);
            const layout = D.renderTemplate(fill, { kind, content, brandName: kit ? 'Copperline Studio' : '', cover: kit ? 'band' : 'paper', variant });
            const file = path.join(work, `${ni}-${kind.id}-${variant}-${kit ? 'kit' : 'plain'}.html`);
            writeFileSync(file, D.designPage({ kind, theme, title: content.title, layout, blocks: content.blocks, logos: {}, brandName: kit ? 'Copperline Studio' : '', foot: content.foot, fonts, keepAll: false, nonce: 'golden' }));
            await app.send('Page.navigate', { url: pathToFileURL(file).href });
            let report = null;
            for (let i = 0; i < 200 && !report; i++) {
              await sleep(40);
              report = await app.ev('window.__report || null');
            }
            const name = `${path.basename(file, '.html')}`;
            assert.ok(report, `${name}: the page reported`);
            if (kind.pages) assert.equal(report.pages, kind.pages, `${name}: ${kind.pages} pages`);
            for (const p of report.problems.filter((x) => FAIL.includes(x.kind))) found.push(`${name} p${p.page} ${p.kind}: ${p.words}`);
            // Colour discipline: headings and table heads in ink, never the accent.
            const inked = await app.ev(`(() => { const ink = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim(); const acc = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(); const hex = (c) => '#' + c.match(/\\d+/g).slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join(''); return [...document.querySelectorAll('section.page:not(.t-cover-colour):not(.t-poster-colour):not(.t-title) :is(h2, h3, th)')].filter((e) => hex(getComputedStyle(e).color) === acc).length; })()`);
            assert.equal(inked, 0, `${name}: headings and table heads are ink`);
          }
        }
      }
    }
  } finally {
    app.close();
  }
  assert.deepEqual(found, [], `the checks found problems:\n${found.join('\n')}`);
});
