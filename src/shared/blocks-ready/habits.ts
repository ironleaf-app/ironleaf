import type { BlockCode } from '../block-note';

export const habits: BlockCode = {
  html: `<div class="top">
  <h2 id="week"></h2>
  <span class="fact" id="sum"></span>
  <span class="go"><button class="quiet" id="back" aria-label="The week before">←</button><button class="quiet" id="on" aria-label="The week after">→</button></span>
</div>
<table>
  <thead><tr id="days"></tr></thead>
  <tbody id="rows"></tbody>
</table>
<input id="more" class="plain" aria-label="Add a habit" placeholder="Add a habit">`,
  css: `.top { display: flex; align-items: baseline; gap: var(--s-3); margin-bottom: var(--s-2); }
.go { margin-inline-start: auto; }
.go button { padding-inline: var(--s-2); }
.go button:disabled { visibility: hidden; }
th, td { padding: 3px; text-align: center; font-weight: 400; }
thead th { font: var(--f-0)/1.3 var(--fact); color: var(--ink-3); padding-bottom: var(--s-1); }
thead th b { display: block; font-weight: 400; color: var(--ink-4); }
thead .today, thead .today b { color: var(--leaf); font-weight: 700; }
th.name { text-align: start; width: 40%; }
th.name input { width: 100%; font: var(--f-3)/1.4 var(--prose); padding-inline: 0; }
td button { width: 100%; max-width: 46px; height: 32px; min-height: 0; padding: 0; border-color: var(--rule); transition: background var(--fast); }
td button svg { width: 14px; height: 14px; fill: none; stroke: var(--on-leaf); stroke-width: 2.4; stroke-dasharray: 20; stroke-dashoffset: 20; transition: stroke-dashoffset var(--slow) var(--settle); vertical-align: middle; }
td button[aria-pressed='true'] { background: var(--leaf); border-color: var(--leaf); }
td button[aria-pressed='true'] svg { stroke-dashoffset: 0; }
td.ahead button { border-style: dashed; border-color: var(--rule-2); }
td.run { width: 7.5em; text-align: end; font: var(--f-1)/1.3 var(--fact); color: var(--ink-3); white-space: nowrap; }
tbody tr + tr > * { border-top: 1px solid var(--rule-2); }
#more { margin-top: var(--s-2); width: min(100%, 16em); padding-inline: 0; }
@container block (width < 520px) { td.run, thead .run { display: none; } th.name { width: 34%; } th, td { padding: 3px 1px; } }`,
  js: String.raw`const $ = (id) => document.getElementById(id);
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const TICK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.4 3.4L13 4.6"/></svg>';
let back = 0;

const monday = (weeks) => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate() - (n.getDay() + 6) % 7 - weeks * 7); };
const short = (d) => d.getDate() + ' ' + MONTHS[d.getMonth()];
const lineOf = (weeks) => 'Week of ' + short(monday(weeks)) + ' ' + monday(weeks).getFullYear();
const habits = () => block.get('Habits').split(',').map((h) => h.trim()).filter(Boolean);
const clean = (h) => h.replace(/[,;]/g, ' ').replace(/ +/g, ' ').trim();

// "Walk Mon Tue; Read Mon" as each habit and its days.
function read(weeks) {
  const out = new Map();
  for (const part of block.get(lineOf(weeks)).split(';')) {
    const words = part.trim().split(' ');
    const days = [];
    while (words.length > 1 && DAYS.includes(words[words.length - 1])) days.unshift(words.pop());
    if (words[0] && days.length) out.set(words.join(' '), days);
  }
  return out;
}
function write(weeks, week) {
  block.set(lineOf(weeks), [...week].filter(([, d]) => d.length).map(([h, d]) => h + ' ' + d.join(' ')).join('; ') || null);
}
function press(habit, day) {
  const week = read(back);
  const had = week.get(habit) || [];
  week.set(habit, DAYS.filter((d) => (d === day) !== had.includes(d)));
  write(back, week);
}
// Days in a row up to today. Today itself doesn't break it until it is over.
function run(habit) {
  const today = (new Date().getDay() + 6) % 7;
  let n = 0;
  for (let w = 0; w < 60; w++) {
    const days = read(w).get(habit) || [];
    for (let i = w ? 6 : today; i >= 0; i--) {
      if (days.includes(DAYS[i])) n++;
      else if (w || i !== today) return n;
    }
  }
  return n;
}
function rename(was, now) {
  const name = clean(now);
  if (name === was) return draw();
  block.set('Habits', habits().map((h) => (h === was ? name : h)).filter(Boolean).join(', '));
  if (!name) return;
  for (let w = 0; w < 120; w++) {
    const week = read(w);
    if (week.has(was)) write(w, new Map([...week].map(([h, d]) => [h === was ? name : h, d])));
  }
}

function draw() {
  const from = monday(back);
  const today = (new Date().getDay() + 6) % 7;
  $('week').textContent = back === 0 ? 'This week' : back === 1 ? 'Last week' : 'Week of ' + short(from);
  $('on').disabled = back === 0;
  $('days').replaceChildren(document.createElement('th'), ...DAYS.map((d, i) => {
    const th = document.createElement('th');
    const n = document.createElement('b');
    n.textContent = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i).getDate();
    th.append(d, n);
    if (!back && i === today) th.className = 'today';
    return th;
  }), Object.assign(document.createElement('th'), { className: 'run' }));

  const week = read(back);
  const all = habits();
  const rows = $('rows');
  while (rows.children.length > all.length) rows.lastChild.remove();
  all.forEach((habit, n) => {
    const row = rows.children[n] || rows.insertRow();
    if (!row.children.length) {
      const th = document.createElement('th');
      th.className = 'name';
      const name = Object.assign(document.createElement('input'), { className: 'plain', title: 'Clear its name to take it out' });
      name.addEventListener('change', () => rename(habits()[n], name.value));
      th.append(name);
      row.append(th);
      DAYS.forEach((d) => {
        const b = document.createElement('button');
        b.innerHTML = TICK;
        b.addEventListener('click', () => press(habits()[n], d));
        row.insertCell().append(b);
      });
      row.insertCell().className = 'run';
    }
    const days = week.get(habit) || [];
    row.querySelector('input').value = habit;
    row.querySelector('input').setAttribute('aria-label', 'Habit ' + (n + 1));
    row.querySelectorAll('button').forEach((b, i) => {
      b.setAttribute('aria-pressed', days.includes(DAYS[i]));
      b.setAttribute('aria-label', habit + ', ' + DAYS[i]);
      b.parentNode.className = !back && i > today ? 'ahead' : '';
    });
    const r = run(habit);
    row.lastChild.textContent = r > 1 ? r + ' days running' : '';
  });
  const done = all.reduce((sum, h) => sum + (week.get(h) || []).length, 0);
  $('sum').textContent = all.length ? done + ' of ' + all.length * 7 : '';
}

$('back').addEventListener('click', () => { back++; draw(); });
$('on').addEventListener('click', () => { back = Math.max(0, back - 1); draw(); });
$('more').addEventListener('change', (e) => {
  const name = clean(e.target.value);
  e.target.value = '';
  if (name && !habits().includes(name)) block.set('Habits', [...habits(), name].join(', '));
});
block.onChange(draw);
let day = new Date().getDate();
setInterval(() => { if (new Date().getDate() !== day) { day = new Date().getDate(); draw(); } }, 30000);`,
};
