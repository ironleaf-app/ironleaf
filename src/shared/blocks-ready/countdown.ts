import type { BlockCode } from '../block-note';

export const countdown: BlockCode = {
  html: `<div class="top">
  <output id="n"></output>
  <div class="words">
    <input id="what" class="plain" aria-label="What is coming" placeholder="What are you counting down to?">
    <p><span id="said"></span> <label id="when"><span id="day-said"></span><input id="day" type="date" aria-label="The day"></label></p>
  </div>
</div>
<div id="strip" role="img"></div>`,
  css: `.top { display: flex; align-items: center; gap: var(--s-4); }
#n { font: 600 calc(var(--f-7) * 1.9)/1 var(--head); color: var(--leaf); }
.words { flex: 1; min-width: 0; }
#what { width: 100%; font: 600 var(--f-5)/1.25 var(--head); padding-inline: 0; }
p { color: var(--ink-2); }
#when { position: relative; color: var(--leaf); cursor: pointer; }
#when:hover { text-decoration: underline; text-underline-offset: 3px; }
#day { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
#when:focus-within { outline: 2px solid var(--leaf); outline-offset: 2px; }
#strip { display: flex; align-items: flex-end; gap: 3px; height: 26px; margin-top: var(--s-4); }
#strip i { flex: 0 1 26px; height: 14px; background: var(--rule); transition: background var(--slow), height var(--slow) var(--settle); }
#strip i.end { height: 8px; }
#strip i.gone { background: var(--leaf); }
#strip i.now { height: 26px; background: var(--leaf); }
@container block (width < 420px) { .top { align-items: flex-start; flex-direction: column; gap: var(--s-1); } .words { width: 100%; } #strip { gap: 2px; } }`,
  js: String.raw`const $ = (id) => document.getElementById(id);
const DAY = 86400000;
const two = (n) => String(n).padStart(2, '0');

// A day as somebody might type it: 2026-12-24, 24/12/2026 or 24 Dec 2026.
function readDay(words) {
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(words);
  if (m) return new Date(+m[1], m[2] - 1, +m[3]);
  m = /^(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})/.exec(words);
  if (m) return new Date(+m[3], m[2] - 1, +m[1]);
  const t = Date.parse(words + (/\d{4}/.test(words) ? '' : ' ' + new Date().getFullYear()));
  return Number.isNaN(t) ? null : new Date(t);
}
const start = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const between = (a, b) => Math.round((start(b) - start(a)) / DAY);
const say = (d) => d.toLocaleDateString(block.locale, { weekday: 'short' }) + ' ' + d.getDate() + ' ' + d.toLocaleDateString(block.locale, { month: 'short' }) + (d.getFullYear() === new Date().getFullYear() ? '' : ' ' + d.getFullYear());

function draw() {
  const now = new Date();
  const day = readDay(block.get('Day'));
  $('what').value = block.get('What');
  $('day').value = day ? day.getFullYear() + '-' + two(day.getMonth() + 1) + '-' + two(day.getDate()) : '';
  $('day-said').textContent = day ? say(day) : 'Choose the day';
  $('strip').hidden = !day;
  if (!day) { $('n').textContent = ''; $('said').textContent = ''; return; }

  const left = between(now, day);
  $('n').textContent = left === 0 ? 'Today' : Math.abs(left).toLocaleString(block.locale);
  $('said').textContent = left === 0 ? 'It’s here,' : (Math.abs(left) === 1 ? 'day ' : 'days ') + (left > 0 ? 'to go, until' : 'ago, on');

  // A mark for each day since it was started, or for each week or month when there are too many days to see.
  const from = readDay(block.get('From')) || now;
  const all = Math.max(1, between(from, day));
  const each = all <= 60 ? 1 : all <= 420 ? 7 : 30;
  const count = Math.min(120, Math.ceil(all / each));
  const done = Math.min(count, Math.floor(between(from, now) / each));
  const strip = $('strip');
  while (strip.children.length < count + 1) strip.append(document.createElement('i'));
  while (strip.children.length > count + 1) strip.lastChild.remove();
  [...strip.children].forEach((mark, i) => {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i * each);
    mark.className = i === done ? 'now' : (i < done ? 'gone ' : '') + (each === 1 && d.getDay() % 6 === 0 ? 'end' : '');
    mark.title = say(d);
  });
  strip.setAttribute('aria-label', Math.max(0, between(from, now)) + ' of ' + all + ' days gone');
}

$('what').addEventListener('change', (e) => block.set('What', e.target.value));
$('day').addEventListener('change', (e) => e.target.value && block.set('Day', e.target.value));
$('when').addEventListener('click', () => { try { $('day').showPicker(); } catch {} });
block.onChange(draw);

// It is a day less at midnight.
let shown = new Date().getDate();
setInterval(() => { if (new Date().getDate() !== shown) { shown = new Date().getDate(); draw(); } }, 30000);`,
};
