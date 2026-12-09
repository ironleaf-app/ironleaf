// node --test tests/looks-gallery-31.test.mjs — the looks gallery (3.1, 10 Dec 2026, plan row #30). Settings › Look
// offers whole looks (src/shared/looks.ts): each one a palette the app already has, an accent from the list, a density,
// and its own fonts, corners and dark ground. Every look's dark ground reads as Dark does (the same bars as
// tests/looks-accents.test.mjs: words 7:1, muted 4.5:1 on the page, side bar and cards, faint 3:1, every accent's
// words 4.5:1), its light colours are its palette's own (already held to those bars), the gallery's cards draw the
// real tokens (Ironleaf's dark card is Dark itself), and picking a look sets its choices and keeps it. Tokens only.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-looks-gallery-'));
let L, P;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  for (const [name, file] of [['looks', 'src/shared/looks.ts'], ['prefs', 'src/shared/prefs.ts']]) {
    const entry = path.join(work, `${name}.ts`);
    writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, file))};\n`);
    await build({ input: entry, platform: 'node', output: { file: path.join(work, `${name}.mjs`), format: 'esm' }, logLevel: 'silent' });
  }
  L = await import(pathToFileURL(path.join(work, 'looks.mjs')).href);
  P = await import(pathToFileURL(path.join(work, 'prefs.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const lin = (h) => [1, 3, 5].map((i) => {
  const v = parseInt(h.slice(i, i + 2), 16) / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});
const lum = (h) => {
  const [r, g, b] = lin(h);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const x = lum(a), y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const token = (body, name) => body.match(new RegExp(`${name}:\\s*(#[0-9a-f]{6})`, 'i'))?.[1] ?? assert.fail(`no ${name}`);
const palettes = read('src/renderer/src/styles/palettes.css');
const darkLook = (id) => palettes.match(new RegExp(`:root\\[data-theme='dark'\\]\\[data-look='${id}'\\] \\{([^}]*)\\}`, 's'))?.[1];
const toOklch = (h) => {
  const [r, g, b] = lin(h);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  return [L, Math.hypot(a, bb), Math.atan2(bb, a)];
};
const lumOklch = (L, C, h) => {
  const a = C * Math.cos(h), b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  const clip = (v) => Math.min(1, Math.max(0, v));
  return 0.2126 * clip(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)
    + 0.7152 * clip(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)
    + 0.0722 * clip(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s);
};

test('six to ten looks, each built from choices the app already has', () => {
  assert.ok(L.LOOKS.length >= 6 && L.LOOKS.length <= 10, `${L.LOOKS.length} looks`);
  assert.equal(L.LOOKS[0].id, 'ironleaf', 'the house look first');
  assert.equal(P.DEFAULT_PREFS.look, 'ironleaf', 'a new install opens with it');
  const ironleaf = L.LOOKS[0];
  assert.deepEqual([ironleaf.palette, ironleaf.accent, ironleaf.density], [P.DEFAULT_PREFS.palette, P.DEFAULT_PREFS.accent, P.DEFAULT_PREFS.density], 'the house look is the defaults');
  for (const l of L.LOOKS) {
    assert.ok(P.PALETTE_IDS.includes(l.palette), `${l.id}: its palette is one of the app's`);
    assert.ok(P.ACCENTS.some((a) => a.value === l.accent), `${l.id}: its accent is one of the app's`);
    assert.ok(['comfortable', 'compact'].includes(l.density), `${l.id}: a density the app has`);
    assert.ok(l.name && l.words && l.fonts && l.corners, `${l.id}: named and described`);
  }
  assert.equal(new Set(L.LOOKS.map((l) => l.palette)).size, L.LOOKS.length, 'each look its own colours');
});

test('picking a look sets its choices at once and keeps it; an unknown look falls back', () => {
  for (const l of L.LOOKS) {
    const next = P.mergePrefs(P.DEFAULT_PREFS, L.lookPatch(l.id));
    assert.deepEqual([next.look, next.palette, next.accent, next.density], [l.id, l.palette, l.accent, l.density], l.id);
    assert.ok(L.lookIntact(next), `${l.id} is intact once picked`);
    assert.ok(!L.lookIntact({ ...next, accent: '#000000' }), `${l.id} says when its colours were changed`);
  }
  assert.equal(P.mergePrefs(P.DEFAULT_PREFS, { look: 'nope' }).look, 'ironleaf');
  assert.equal(P.loadPrefs({}).look, 'ironleaf');
});

test('every look’s dark ground reads as Dark does: words, muted and faint words, and every accent', () => {
  const base = read('src/renderer/src/styles.css').match(/:root\[data-theme='dark'\] \{([^}]*)\}/s)?.[1] ?? assert.fail('no dark :root');
  const bad = [];
  for (const l of L.LOOKS) {
    const body = l.id === 'ironleaf' ? base : darkLook(l.id) ?? assert.fail(`${l.id} has no dark block`);
    const page = token(body, '--bg'), side = token(body, '--bg-side'), raised = token(body, '--bg-raised');
    const text = token(body, '--text'), muted = token(body, '--text-muted'), faint = token(body, '--text-faint');
    for (const [ground, g] of [['page', page], ['side bar', side], ['card', raised]]) {
      if (ratio(text, g) < 7) bad.push(`${l.id}: words on the ${ground} ${ratio(text, g).toFixed(2)}`);
      if (ratio(muted, g) < 4.5) bad.push(`${l.id}: muted words on the ${ground} ${ratio(muted, g).toFixed(2)}`);
      if (ratio(faint, g) < 3) bad.push(`${l.id}: faint words on the ${ground} ${ratio(faint, g).toFixed(2)}`);
      for (const a of P.ACCENTS) {
        const [Lc, C, h] = toOklch(a.value), y = lumOklch(Math.max(Lc, 0.74), C, h);
        const r = (Math.max(y, lum(g)) + 0.05) / (Math.min(y, lum(g)) + 0.05);
        if (r < 4.5) bad.push(`${l.id}: ${a.name} words on the ${ground} ${r.toFixed(2)}`);
      }
    }
    if (l.id !== 'ironleaf') {
      // The dark tokens Dark sets for surfaces and words, all set again (a missing one would fall back to Dark's navy).
      for (const t of ['--bg', '--bg-side', '--bg-soft', '--bg-raised', '--bg-hover', '--bg-sunken', '--bg-active', '--bg-code', '--border', '--border-strong', '--text', '--text-strong', '--text-muted', '--text-faint', '--text-ink', '--rail-ink', '--rail-muted', '--on-ink', '--on-primary', '--hero-1', '--hero-2', '--scroll'])
        if (!new RegExp(`${t}:`).test(body)) bad.push(`${l.id}: no ${t}`);
    }
  }
  assert.deepEqual(bad, [], bad.join('\n'));
});

test('the gallery’s cards draw the real tokens: light from the palette blocks, dark from the look (Ironleaf’s is Dark)', () => {
  for (const id of P.PALETTE_IDS)
    assert.ok(palettes.includes(`.look-mini[data-mini-palette='${id}'], :root[data-theme='light'][data-palette='${id}'] {`), `${id}: the card's light half is the palette block itself`);
  for (const l of L.LOOKS.filter((x) => x.id !== 'ironleaf'))
    assert.ok(palettes.includes(`.look-mini[data-mini='dark'][data-look='${l.id}'],\n:root[data-theme='dark'][data-look='${l.id}'] {`), `${l.id}: the card's dark half is the look's own block`);
  const base = read('src/renderer/src/styles.css').match(/:root\[data-theme='dark'\] \{([^}]*)\}/s)[1];
  const card = palettes.match(/\.look-mini\[data-mini='dark'\]\[data-look='ironleaf'\] \{([^}]*)\}/s)?.[1] ?? assert.fail('no Ironleaf dark card');
  for (const t of ['--bg', '--bg-side', '--bg-raised', '--bg-hover', '--border', '--border-strong', '--text', '--text-strong', '--text-muted', '--text-faint'])
    assert.equal(token(card, t), token(base, t), `Ironleaf's dark card ${t} is Dark's`);
});

test('fonts and corners are tokens per look, the gallery sits first in Look, and nothing is hard-coded', () => {
  const css = read('src/renderer/src/styles/premium-31-looks.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/#[0-9a-f]{3,8}\b|\brgba?\(/i.test(css), 'no colour literal outside palettes.css');
  assert.ok(!/border-radius:\s*\d/.test(css) && !/box-shadow:\s*(?!\s|var\()/.test(css), 'radius and shadow from tokens');
  for (const l of L.LOOKS.filter((x) => x.id !== 'ironleaf' && x.id !== 'harbour'))
    assert.ok(css.includes(`:root[data-look='${l.id}']`), `${l.id} sets its own fonts or corners`);
  assert.ok(read('src/renderer/src/App.tsx').includes('document.documentElement.dataset.look = prefs.look'), 'the window carries the look');
  const tsx = read('src/renderer/src/components/Settings.tsx');
  const lookAt = tsx.indexOf('function Look(');
  assert.ok(tsx.indexOf('<LookGallery', lookAt) > 0 && tsx.indexOf('<LookGallery', lookAt) < tsx.indexOf('title="Theme"', lookAt), 'the gallery comes first in Look');
  assert.ok(tsx.includes('role="radio" aria-checked={on} className="look-card" onClick={() => set(lookPatch(l.id))}'), 'each look a radio that applies at once');
  assert.ok(read('src/renderer/src/lib/settingsSearch.ts').includes("title: 'Looks'"), 'findable in Settings search');
});
