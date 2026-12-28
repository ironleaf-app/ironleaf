import type { BlockCode } from '../block-note';

export const colours: BlockCode = {
  html: `<div id="all"></div>
<button class="quiet" id="more">Add a colour</button>`,
  css: `#all { display: grid; grid-template-columns: repeat(auto-fill, minmax(128px, 1fr)); gap: var(--s-4) var(--s-3); }
.one { min-width: 0; }
.swatch { position: relative; display: flex; align-items: flex-end; height: 104px; padding: var(--s-2) var(--s-3); border-radius: var(--r); font: 600 var(--f-6)/1 var(--head); cursor: pointer; transition: background var(--fast); }
.swatch input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
.swatch:focus-within { outline: 2px solid var(--leaf); outline-offset: 2px; }
.name { display: block; width: 100%; margin-top: var(--s-1); font: 500 var(--f-3)/1.4 var(--prose); padding-inline: 0; }
.code { display: block; width: 100%; font: var(--f-1)/1.4 var(--fact); color: var(--ink-2); padding: 0; }
.fact { margin-top: var(--s-0); }
#more { margin-top: var(--s-2); padding-inline: 0; }`,
  js: String.raw`const $ = (id) => document.getElementById(id);
const el = (tag, props) => Object.assign(document.createElement(tag), props);
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const full = (code) => { const hex = code.length === 4 ? '#' + [...code.slice(1)].map((c) => c + c).join('') : code; return hex.toUpperCase(); };
const all = () => block.lines().filter(([, v]) => HEX.test(v)).map(([name, v]) => ({ name, hex: full(v) }));

// How well one is read on the other, as the web's own rule counts it: 4.5 to 1 is enough for ordinary words.
const light = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

function draw() {
  $('all').replaceChildren(...all().map((c, i) => {
    const white = ratio(c.hex, '#FFFFFF'), black = ratio(c.hex, '#000000');
    const best = white >= 4.5 || white > black ? 'white' : 'black';
    const one = el('div', { className: 'one' });
    const swatch = el('label', { className: 'swatch', textContent: 'Aa', title: 'Change it' });
    swatch.style.background = c.hex;
    swatch.style.color = best;
    const pick = el('input', { type: 'color', value: c.hex.toLowerCase(), id: 'p' + i });
    pick.setAttribute('aria-label', 'Change ' + c.name);
    pick.addEventListener('input', () => { swatch.style.background = pick.value; code.value = full(pick.value); });
    pick.addEventListener('change', () => block.set(c.name, full(pick.value)));
    swatch.append(pick);
    const name = el('input', { className: 'plain name', value: c.name, id: 'n' + i, title: 'Clear its name to take it out' });
    name.setAttribute('aria-label', 'Name');
    name.addEventListener('change', () => (name.value.trim() ? block.rename(c.name, name.value) : block.set(c.name, null)));
    const code = el('input', { className: 'plain code', value: c.hex, id: 'h' + i, spellcheck: false });
    code.setAttribute('aria-label', 'Code of ' + c.name);
    code.addEventListener('focus', () => code.select());
    code.addEventListener('change', () => { const v = '#' + code.value.trim().replace(/^#/, ''); if (HEX.test(v)) block.set(c.name, full(v)); else draw(); });
    const r = best === 'white' ? white : black;
    one.append(swatch, name, code, el('p', { className: 'fact', textContent: 'Read ' + best + ' on it, ' + r.toFixed(1) + ' to 1' }));
    return one;
  }));
}

$('more').addEventListener('click', () => {
  const taken = block.lines().map(([n]) => n.toLowerCase());
  let n = all().length + 1;
  while (taken.includes('colour ' + n)) n++;
  const hue = (n * 137) % 360;
  // A new one a good way round from the last, in the same quiet strength.
  const part = (k) => { const x = (k + hue / 30) % 12; return Math.round(255 * (0.45 - 0.18 * Math.max(-1, Math.min(x - 3, 9 - x, 1)))).toString(16).padStart(2, '0'); };
  block.set('Colour ' + n, full('#' + part(0) + part(8) + part(4)));
  setTimeout(() => { const i = $('n' + (all().length - 1)); i.focus(); i.select(); });
});
block.onChange(draw);`,
};
