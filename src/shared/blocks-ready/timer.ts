import type { BlockCode } from '../block-note';

export const timer: BlockCode = {
  html: `<div class="top">
  <output id="clock" aria-live="off"></output>
  <div class="press"><button class="main" id="go"></button><button id="lap">Lap</button><button class="quiet" id="again">Start over</button></div>
</div>
<div class="line"><i id="line"></i></div>
<div class="set">
  <span class="kinds" role="group" aria-label="Kind"><button class="quiet" id="down">Timer</button><button class="quiet" id="up">Stopwatch</button></span>
  <span id="lengths"><button class="quiet" data-m="5">5</button><button class="quiet" data-m="10">10</button><button class="quiet" data-m="25">25</button><button class="quiet" data-m="50">50</button><label class="fact"><input id="length" class="plain" aria-label="Length in minutes" inputmode="numeric"> minutes</label></span>
  <span class="fact" id="says" role="status"></span>
</div>
<ol id="laps"></ol>`,
  css: `.top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--s-2) var(--s-4); }
#clock { font: 600 calc(var(--f-7) * 1.7)/1.1 var(--head); }
/* A place as wide for every figure, so none of them moves as it runs. */
#clock i { display: inline-block; width: .66em; text-align: center; font-style: normal; }
#clock small { font-size: .5em; font-weight: 400; color: var(--ink-3); }
.runs #clock { color: var(--leaf); }
.over #clock { color: var(--red); }
.press { display: flex; gap: var(--s-2); }
#go { min-width: 5.5em; }
.line { height: 3px; margin-block: var(--s-3) var(--s-2); background: var(--rule-2); overflow: hidden; }
.line i { display: block; height: 100%; background: var(--leaf); transform-origin: 0 0; }
.over .line i { background: var(--red); }
.set { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-1) var(--s-4); }
.set button { padding-inline: var(--s-1); min-width: 0; }
.kinds { display: inline-flex; gap: var(--s-2); margin-inline-start: calc(-1 * var(--s-1)); }
.set button[aria-pressed='true'] { color: var(--leaf); border-bottom-color: var(--leaf); border-radius: 0; }
#lengths { display: inline-flex; align-items: center; gap: var(--s-1); }
#length { width: 3.4em; font: inherit; color: var(--ink); text-align: end; }
#says { margin-inline-start: auto; }
ol { list-style: none; margin: var(--s-2) 0 0; padding: 0; max-height: 260px; overflow-y: auto; }
li { display: grid; grid-template-columns: 4em 1fr 1fr; padding: var(--s-1) 0; border-top: 1px solid var(--rule-2); font: var(--f-1)/1.5 var(--fact); font-variant-numeric: tabular-nums; color: var(--ink-2); }
li.quick { color: var(--leaf); }
li.slow { color: var(--red); }
li span:last-child { text-align: end; color: var(--ink-3); }`,
  js: String.raw`const $ = (id) => document.getElementById(id);
const two = (n) => String(n).padStart(2, '0');

// Minutes and seconds, as they are written in the note: 25:00, 1:02:09, 0:42.3.
function read(words) {
  const p = String(words).trim().split(':').map(Number);
  return p.some(Number.isNaN) || !words ? 0 : (p.length === 1 ? p[0] * 60 : p.reduce((s, x) => s * 60 + x, 0)) * 1000;
}
function say(ms, tenths) {
  const t = Math.max(0, tenths ? Math.floor(ms / 100) / 10 : Math.round(ms / 1000));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = Math.floor(t % 60);
  return (h ? h + ':' + two(m) : m) + ':' + two(s) + (tenths ? '.' + Math.round((t % 1) * 10) % 10 : '');
}
const stamp = (d) => d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + ' ' + two(d.getHours()) + ':' + two(d.getMinutes()) + ':' + two(d.getSeconds()) + '.' + Math.floor(d.getMilliseconds() / 100);
const length = () => read(block.get('Length'));
const since = () => { const t = Date.parse(block.get('Running since').replace(' ', 'T')); return Number.isNaN(t) ? 0 : t; };
// It is worked out from when it was started, so it is right after the note was closed for an hour.
const gone = () => read(block.get('Time')) + (since() ? Math.max(0, Date.now() - since()) : 0);
const laps = () => block.lines().filter(([n]) => /^Lap \d+$/i.test(n)).map(([, v]) => read(v));

let rang = true;
function ring() {
  if (block.get('Sound').toLowerCase() === 'off') return;
  try {
    const a = new AudioContext();
    [659, 880].forEach((hz, i) => {
      const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + i * 0.28;
      o.frequency.value = hz;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.16, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.1);
      o.connect(g).connect(a.destination);
      o.start(t);
      o.stop(t + 1.2);
    });
  } catch {}
}

function tick() {
  const all = length();
  const now = gone();
  const over = all && now >= all;
  if (over && !rang && since()) ring();
  rang = over || !since();
  const words = all ? (over ? '+' + say(now - all) : say(Math.ceil((all - now) / 1000) * 1000)) : say(now, true);
  const dot = words.indexOf('.');
  const small = document.createElement('small');
  const main = [...(dot > 0 ? words.slice(0, dot) : words)].map((c) => (/\d/.test(c) ? Object.assign(document.createElement('i'), { textContent: c }) : c));
  if (dot > 0) small.textContent = words.slice(dot);
  $('clock').replaceChildren(...main, small);
  $('line').style.transform = 'scaleX(' + (all ? Math.min(1, now / all) : 0) + ')';
  document.body.className = (since() ? 'runs' : '') + (over ? ' over' : '');
  $('says').textContent = over ? 'Time’s up' : since() && all ? 'Ends at ' + new Date(Date.now() + all - now).toLocaleTimeString(block.locale, { hour: 'numeric', minute: '2-digit' }) : '';
}
function draw() {
  const on = !!since(), all = length();
  $('go').textContent = on ? 'Pause' : gone() ? 'Go on' : 'Start';
  $('lap').hidden = !!all;
  $('lap').disabled = !on;
  $('again').hidden = !gone() && !on;
  $('down').setAttribute('aria-pressed', !!all);
  $('up').setAttribute('aria-pressed', !all);
  $('lengths').hidden = !all;
  document.querySelector('.line').style.visibility = all ? '' : 'hidden';
  $('length').value = all ? (all % 60000 ? say(all) : all / 60000) : '';
  document.querySelectorAll('[data-m]').forEach((b) => b.setAttribute('aria-pressed', all === b.dataset.m * 60000));
  const marks = laps();
  const each = marks.map((t, i) => t - (marks[i - 1] || 0));
  const [quick, slow] = [Math.min(...each), Math.max(...each)];
  $('laps').hidden = !marks.length;
  $('laps').replaceChildren(...marks.map((t, i) => {
    const li = document.createElement('li');
    for (const w of ['Lap ' + (i + 1), say(each[i], true), say(t, true)]) li.append(Object.assign(document.createElement('span'), { textContent: w }));
    if (each.length > 2) li.className = each[i] === quick ? 'quick' : each[i] === slow ? 'slow' : '';
    return li;
  }).reverse());
  tick();
}

const clear = () => { block.set('Running since', null); block.set('Time', null); block.lines().forEach(([n]) => /^Lap \d+$/i.test(n) && block.set(n, null)); };
$('go').addEventListener('click', () => {
  if (since()) { block.set('Time', say(gone(), true)); block.set('Running since', null); }
  else block.set('Running since', stamp(new Date()));
});
$('lap').addEventListener('click', () => block.set('Lap ' + (laps().length + 1), say(gone(), true)));
$('again').addEventListener('click', clear);
$('up').addEventListener('click', () => { if (length()) { clear(); block.set('Length', null); } });
$('down').addEventListener('click', () => { if (!length()) { clear(); block.set('Length', '25:00'); } });
document.querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => block.set('Length', b.dataset.m + ':00')));
$('length').addEventListener('change', (e) => { const ms = read(e.target.value); if (ms) block.set('Length', say(ms)); else draw(); });
block.onChange(draw);
setInterval(() => since() && tick(), 100);`,
};
