import type { BlockCode } from '../block-note';

export const decision: BlockCode = {
  html: `<input id="question" class="plain" aria-label="The question" placeholder="What are you deciding?">
<div class="wide"><table>
  <thead><tr id="heads"></tr></thead>
  <tbody id="rows"></tbody>
</table></div>
<div class="foot"><button class="quiet" id="more-choice">Add a choice</button><button class="quiet" id="more-matter">Add what matters</button><span class="fact" id="says" role="status"></span></div>`,
  css: `#question { width: 100%; font: 600 var(--f-5)/1.3 var(--head); padding-inline: 0; margin-bottom: var(--s-2); }
.wide { overflow-x: auto; }
th, td { padding: var(--s-2) var(--s-3) var(--s-2) 0; text-align: start; font-weight: 400; vertical-align: middle; }
thead th { vertical-align: bottom; border-bottom: 1px solid var(--ink-3); }
tbody tr + tr > * { border-top: 1px solid var(--rule-2); }
textarea.name { display: block; width: 100%; padding-inline: 0; }
tbody textarea.name { min-width: 7em; font: 500 var(--f-3)/1.35 var(--prose); }
thead textarea.name { min-width: 5.5em; padding: 0; font: var(--f-1)/1.35 var(--fact); color: var(--ink-2); }
.marks { display: inline-flex; gap: 3px; padding: 6px 0; cursor: pointer; border-radius: var(--r-s); touch-action: manipulation; }
.marks i { width: 11px; height: 16px; background: var(--rule-2); transition: background var(--fast); }
.marks i.on { background: var(--ink-3); }
thead .marks i { height: 6px; }
tr.best .marks i.on { background: var(--leaf); }
.marks:hover i { background: var(--rule); }
.marks:hover i.on { background: var(--leaf); }
td.total { width: 26%; min-width: 7.5em; padding-inline-end: 0; }
.total span { display: flex; align-items: baseline; gap: var(--s-2); font: 600 var(--f-4)/1.2 var(--head); }
.total small { font: var(--f-0)/1.3 var(--fact); color: var(--ink-3); }
.total u { display: block; height: 4px; margin-top: 5px; background: var(--ink-4); transform-origin: 0 0; transition: transform var(--slow) var(--settle), background var(--fast); }
tr.best .total span { color: var(--leaf); }
tr.best .total u { background: var(--leaf); }
@container block (width < 540px) {
  th, td { padding-inline-end: var(--s-2); }
  tbody textarea.name { min-width: 5em; }
  thead textarea.name { min-width: 4em; }
  .marks { gap: 2px; }
  .marks i { width: 8px; }
  td.total { width: auto; min-width: 3em; }
}
.foot { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-1); margin-top: var(--s-2); }
.foot button { padding-inline: 0; margin-inline-end: var(--s-3); }
#says { margin-inline-start: auto; }`,
  js: String.raw`const $ = (id) => document.getElementById(id);
const el = (tag, props) => Object.assign(document.createElement(tag), props);
const OWN = ['question', 'what matters'];

// "Cost 3, Time 2" as names and numbers.
const pairs = (words) => words.split(',').map((p) => /^(.*?)\s*(\d+)?$/.exec(p.trim())).filter((m) => m && m[1]).map((m) => [m[1], Math.min(5, +(m[2] || 0))]);
const words = (list) => list.map(([n, v]) => (v ? n + ' ' + v : n)).join(', ');
const matters = () => pairs(block.get('What matters')).map(([n, v]) => [n, v || 1]);
const choices = () => block.lines().filter(([n]) => !OWN.includes(n.toLowerCase()));
const scoreOf = (value, matter) => (pairs(value).find(([n]) => n.toLowerCase() === matter.toLowerCase()) || [0, 0])[1];
const clean = (s) => s.replace(/[,:]/g, ' ').replace(/\s*\d+\s*$/, '').replace(/ +/g, ' ').trim();
const free = (name, taken) => { let n = 1; while (taken.includes((name + ' ' + 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[n - 1]).toLowerCase())) n++; return name + ' ' + 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[n - 1]; };

// Five marks to press: as many as you like the thing.
function marks(id, label, value, least, set) {
  const m = el('span', { className: 'marks', id, tabIndex: 0, title: label + ': ' + value + ' of 5' });
  m.setAttribute('role', 'slider');
  m.setAttribute('aria-label', label);
  m.setAttribute('aria-valuemin', least);
  m.setAttribute('aria-valuemax', 5);
  m.setAttribute('aria-valuenow', value);
  for (let i = 1; i <= 5; i++) m.append(el('i', { className: i <= value ? 'on' : '' }));
  m.addEventListener('click', (e) => {
    const n = [...m.children].indexOf(e.target) + 1 || Math.ceil(((e.clientX - m.getBoundingClientRect().left) / m.offsetWidth) * 5);
    set(n === value ? Math.max(least, n - 1) : n);
  });
  m.addEventListener('keydown', (e) => {
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    const to = by ? value + by : /^[0-5]$/.test(e.key) ? +e.key : null;
    if (to === null) return;
    e.preventDefault();
    set(Math.max(least, Math.min(5, to)));
  });
  return m;
}

function draw() {
  $('question').value = block.get('Question');
  const what = matters();
  const weigh = what.reduce((s, [, w]) => s + w, 0);
  const all = choices().map(([name, value]) => {
    const got = what.map(([n, w]) => [scoreOf(value, n), w]);
    return { name, value, missing: got.filter(([s]) => !s).length, total: weigh ? got.reduce((sum, [s, w]) => sum + s * w, 0) / weigh : 0 };
  });
  const top = Math.max(0, ...all.map((c) => c.total));
  const best = all.filter((c) => c.total === top && top > 0);

  const nameBox = (props, label, keep) => {
    const box = el('textarea', { className: 'plain name', rows: 1, title: 'Clear its name to take it out', ...props });
    box.setAttribute('aria-label', label);
    box.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); box.blur(); } });
    box.addEventListener('change', () => keep(clean(box.value)));
    return box;
  };
  $('heads').replaceChildren(el('th', {}), ...what.map(([name, w], i) => {
    const th = el('th', {});
    const input = nameBox({ value: name, id: 'm' + i }, 'What matters ' + (i + 1), (to) => {
      block.set('What matters', words(matters().map((m, n) => (n === i ? [to, m[1]] : m)).filter((m) => m[0])));
      for (const [c, v] of choices()) block.set(c, words(pairs(v).map((p) => (p[0] === name ? [to, p[1]] : p)).filter((p) => p[0])));
    });
    th.append(input, marks('w' + i, 'How much ' + name + ' matters', w, 1, (v) => block.set('What matters', words(matters().map((m, n) => (n === i ? [m[0], v] : m))))));
    return th;
  }), el('th', {}));

  $('rows').replaceChildren(...all.map((c, r) => {
    const row = el('tr', { className: best.length === 1 && best[0] === c ? 'best' : '' });
    const th = el('th', {});
    th.append(nameBox({ value: c.name, id: 'c' + r }, 'Choice ' + (r + 1), (to) => (to ? block.rename(c.name, to) : block.set(c.name, null))));
    row.append(th);
    what.forEach(([name], i) => {
      const td = el('td', {});
      td.append(marks('s' + r + '-' + i, c.name + ', ' + name, scoreOf(c.value, name), 0, (v) => block.set(c.name, words(matters().map(([n]) => [n, n === name ? v : scoreOf(c.value, n)])))));
      row.append(td);
    });
    const total = el('td', { className: 'total' });
    const span = el('span', { textContent: c.total.toFixed(1) });
    if (c.missing) span.append(el('small', { textContent: c.missing + ' to score' }));
    const bar = el('u', {});
    bar.style.transform = 'scaleX(' + (was.get(c.name) || 0) / 5 + ')';
    requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.transform = 'scaleX(' + c.total / 5 + ')'; }));
    was.set(c.name, c.total);
    total.append(span, bar);
    row.append(total);
    return row;
  }));

  const next = all.filter((c) => c !== best[0]).sort((a, b) => b.total - a.total)[0];
  $('says').textContent = all.length < 2 || !top ? '' : best.length > 1 ? best.map((c) => c.name).join(' and ') + ' are level' : best[0].name + ' is ahead of ' + next.name + ' by ' + (top - next.total).toFixed(1);
}
const was = new Map();

$('question').addEventListener('change', (e) => block.set('Question', e.target.value));
$('more-choice').addEventListener('click', () => {
  const name = free('Choice', choices().map(([n]) => n.toLowerCase()));
  block.set(name, '');
  setTimeout(() => { const i = $('c' + (choices().length - 1)); i.focus(); i.select(); });
});
$('more-matter').addEventListener('click', () => {
  block.set('What matters', words([...matters(), [free('Thing', matters().map(([n]) => n.toLowerCase())), 2]]));
  setTimeout(() => { const i = $('m' + (matters().length - 1)); i.focus(); i.select(); });
});
block.onChange(draw);`,
};
