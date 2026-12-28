import type { BlockCode } from '../block-note';

export const wheel: BlockCode = {
  html: `<input id="question" class="plain" aria-label="The question" placeholder="What is it choosing?">
<div class="both">
  <div class="wheel"><svg id="svg" viewBox="-106 -106 212 212" aria-hidden="true"><g id="turns"></g><path class="point" d="M92 0L106 -7V7Z"/></svg><button id="spin" class="main">Spin</button></div>
  <div class="side">
    <p id="says" role="status"></p>
    <ol id="list"></ol>
    <input id="more" class="plain" aria-label="Add a choice" placeholder="Add a choice">
  </div>
</div>`,
  css: `#question { width: 100%; font: 600 var(--f-5)/1.3 var(--head); padding-inline: 0; margin-bottom: var(--s-2); }
.both { display: grid; grid-template-columns: minmax(0, 270px) minmax(0, 1fr); gap: var(--s-5); align-items: start; }
.wheel { position: relative; display: grid; place-items: center; }
svg { display: block; width: 100%; overflow: visible; }
#turns { transition: transform 3.4s cubic-bezier(.12, .72, .08, 1); }
#turns path { stroke: var(--sheet); stroke-width: 1.5; transition: opacity var(--slow); }
#turns text { font: 600 9px var(--head); fill: var(--ink); text-anchor: end; dominant-baseline: central; }
.dark-ink { fill: var(--ink); }
#turns.shown g:not(.won) path { opacity: .35; }
.point { fill: var(--leaf); stroke: var(--sheet); stroke-width: 2; }
#spin { position: absolute; width: 27%; aspect-ratio: 1; border-radius: 50%; padding: 0; font: 600 var(--f-3)/1 var(--head); box-shadow: 0 0 0 4px var(--sheet); }
#says { min-height: 1.35em; font: 600 var(--f-6)/1.25 var(--head); color: var(--leaf); overflow-wrap: anywhere; }
ol { list-style: none; margin: var(--s-2) 0 0; padding: 0; }
li { display: grid; grid-template-columns: 14px minmax(0, 1fr) auto; align-items: center; gap: var(--s-2); min-height: 34px; border-top: 1px solid var(--rule-2); }
li i { width: 12px; height: 12px; border-radius: var(--r-s); font: var(--f-0)/1 var(--fact); }
li input { width: 100%; padding-inline: 0; }
li button { min-height: 28px; padding-inline: var(--s-1); font-size: var(--f-1); opacity: .001; }
li:hover button, li button:focus-visible, li.out button { opacity: 1; }
li.out input { color: var(--ink-4); text-decoration: line-through; }
li.out i { background: var(--rule-2) !important; }
li.won input { color: var(--leaf); font-weight: 600; }
#more { width: 100%; margin-top: var(--s-1); padding-inline-start: 22px; }
@media (hover: none) { li button { opacity: 1; } }
@container block (width < 480px) { .both { grid-template-columns: 1fr; gap: var(--s-3); } .wheel { max-width: 270px; margin: 0 auto; width: 100%; } }`,
  js: String.raw`const $ = (id) => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const INKS = ['--hi-green', '--hi', '--hi-blue', '--hi-orange', '--hi-purple', '--hi-pink', '--hi-grey'];
const list = (name) => block.get(name).split(',').map((c) => c.trim()).filter(Boolean);
const clean = (s) => s.replace(/,/g, ' ').replace(/ +/g, ' ').trim();
const choices = () => list('Choices');
const inPlay = () => { const out = list('Left out').map((c) => c.toLowerCase()); return choices().filter((c) => !out.includes(c.toLowerCase())); };
const ink = (c) => 'var(' + INKS[choices().indexOf(c) % INKS.length] + ')';
let turned = 0, spinning = false;

const at = (r, a) => (r * Math.cos(a)).toFixed(2) + ' ' + (r * Math.sin(a)).toFixed(2);
// A name on its slice, in two rows if it needs them. A longer one is told by its number, which stands beside it in the list.
function fits(c, n) {
  if (c.length <= 11 && n <= 18) return [c];
  const words = c.split(' ');
  for (let k = 1; k < words.length && n <= 9; k++) {
    const rows = [words.slice(0, k).join(' '), words.slice(k).join(' ')];
    if (rows.every((r) => r.length <= 11)) return rows;
  }
  return null;
}
function slice(c, i, n) {
  const g = document.createElementNS(NS, 'g'), path = document.createElementNS(NS, 'path'), text = document.createElementNS(NS, 'text');
  const step = (Math.PI * 2) / n, from = i * step - step / 2;
  path.setAttribute('d', n === 1 ? 'M100 0A100 100 0 1 1 100 -.01Z' : 'M0 0L' + at(100, from) + 'A100 100 0 ' + (step > Math.PI ? 1 : 0) + ' 1 ' + at(100, from + step) + 'Z');
  path.style.fill = ink(c);
  const rows = fits(c, n) || [String(choices().indexOf(c) + 1)];
  rows.forEach((words, r) => {
    const row = document.createElementNS(NS, 'tspan');
    row.textContent = words;
    row.setAttribute('x', 92);
    row.setAttribute('y', (r - (rows.length - 1) / 2) * 11);
    text.append(row);
  });
  text.setAttribute('transform', 'rotate(' + (i * 360) / n + ')');
  g.append(path, text);
  g.dataset.of = c;
  return g;
}
function show() {
  const last = block.get('Last');
  const won = inPlay().includes(last) ? last : '';
  $('says').textContent = won || (inPlay().length < 2 ? 'Give it two or more to choose from' : '');
  $('turns').classList.toggle('shown', !!won);
  for (const g of $('turns').children) g.classList.toggle('won', g.dataset.of === won);
  for (const li of $('list').children) li.classList.toggle('won', !!won && li.dataset.of === won);
}
function draw() {
  $('question').value = block.get('Question');
  const all = choices(), play = inPlay();
  if ($('turns').dataset.of !== play.join()) {
    $('turns').dataset.of = play.join();
    $('turns').replaceChildren(...play.map((c, i) => slice(c, i, play.length)));
    // It lies as it stopped.
    const won = play.indexOf(block.get('Last'));
    turned = won > 0 ? 360 - (won * 360) / play.length : 0;
    $('turns').style.transition = 'none';
    $('turns').style.transform = 'rotate(' + turned + 'deg)';
  }
  const long = play.some((c) => !fits(c, play.length));
  $('list').replaceChildren(...all.map((c, i) => {
    const li = document.createElement('li'), out = !play.includes(c);
    li.dataset.of = c;
    li.innerHTML = '<i></i><input class="plain" title="Clear it to take it out"><button class="quiet"></button>';
    const [key, name, leave] = li.children;
    if (long) key.textContent = i + 1; else key.style.background = ink(c);
    name.value = c;
    name.id = 'c' + i;
    name.setAttribute('aria-label', 'Choice ' + (i + 1));
    name.addEventListener('change', () => block.set('Choices', choices().map((x, n) => (n === i ? clean(name.value) : x)).filter(Boolean).join(', ')));
    leave.id = 'o' + i;
    leave.textContent = out ? 'Put it back' : 'Leave it out';
    leave.setAttribute('aria-label', leave.textContent + ': ' + c);
    leave.addEventListener('click', () => block.set('Left out', (out ? list('Left out').filter((x) => x.toLowerCase() !== c.toLowerCase()) : [...list('Left out'), c]).join(', ') || null));
    if (out) li.className = 'out';
    return li;
  }));
  $('spin').disabled = play.length < 2;
  if (!spinning) show();
}

function spin() {
  const play = inPlay();
  if (spinning || play.length < 2) return;
  const won = Math.floor((crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32) * play.length);
  const each = 360 / play.length;
  // Somewhere inside its slice, not dead in the middle every time.
  const off = (Math.random() - 0.5) * each * 0.7;
  const land = (((360 - won * each + off) % 360) + 360) % 360;
  turned += 360 * 5 + ((land - (turned % 360) + 360) % 360);
  spinning = true;
  $('says').textContent = '';
  $('turns').classList.remove('shown');
  $('turns').style.transition = block.calm ? 'none' : '';
  $('turns').style.transform = 'rotate(' + turned + 'deg)';
  setTimeout(() => {
    spinning = false;
    block.set('Last', play[won]);
    show();
    if (!block.calm) $('says').animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.8,.25,1)' });
  }, block.calm ? 50 : 3450);
}

$('spin').addEventListener('click', spin);
$('question').addEventListener('change', (e) => block.set('Question', e.target.value));
$('more').addEventListener('change', (e) => {
  const c = clean(e.target.value);
  e.target.value = '';
  if (c && !choices().some((x) => x.toLowerCase() === c.toLowerCase())) block.set('Choices', [...choices(), c].join(', '));
});
block.onChange(draw);`,
};
