import type { BlockCode } from '../block-note';

export const mood: BlockCode = {
  html: `<div class="top"><input id="about" class="plain" aria-label="What it is about" placeholder="What are you keeping an eye on?"><span class="fact" id="sum"></span><span class="go"><button class="quiet" id="back" aria-label="The two weeks before">←</button><button class="quiet" id="on" aria-label="The two weeks after">→</button></span></div>
<div class="chart">
  <div class="words fact"><span>Great</span><span>Good</span><span>Fine</span><span>Low</span><span>Flat</span></div>
  <div id="days"></div>
  <svg id="svg" viewBox="0 0 14 5" preserveAspectRatio="none" aria-hidden="true"><path id="line"/></svg>
</div>
<div id="names" class="fact"></div>
<p class="note"><span class="fact" id="day"></span><input id="said" class="plain" placeholder="A word about it"></p>`,
  css: `.top { display: flex; align-items: baseline; gap: var(--s-3); }
#about { flex: 1; min-width: 0; font: 600 var(--f-4)/1.4 var(--head); padding-inline: 0; }
.go button { padding-inline: var(--s-2); }
.go button:disabled { visibility: hidden; }
.chart { position: relative; display: flex; height: 160px; margin-top: var(--s-2); }
.words { display: flex; flex-direction: column; justify-content: space-around; width: 3.6em; }
#days { flex: 1; display: grid; grid-template-columns: repeat(14, 1fr); border-block: 1px solid var(--rule); background: repeating-linear-gradient(to bottom, transparent 0 calc(20% - 1px), var(--rule-2) calc(20% - 1px) 20%); }
.day { position: relative; cursor: pointer; touch-action: manipulation; }
.day:hover { background: var(--wash-2); }
.day.today { background: var(--wash-2); }
.day.on { box-shadow: inset 0 -3px 0 var(--leaf); }
.day.ahead { cursor: default; background: none; }
.day i { position: absolute; left: 50%; width: 11px; height: 11px; margin: -5.5px; border-radius: 50%; background: var(--leaf); z-index: 1; transition: top var(--slow) var(--settle); }
#svg { position: absolute; inset: 0 0 0 calc(3.6 * var(--f-1)); width: calc(100% - 3.6 * var(--f-1)); height: 100%; pointer-events: none; }
#line { fill: none; stroke: var(--leaf); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; }
#names { display: grid; grid-template-columns: repeat(14, 1fr); margin-inline-start: calc(3.6 * var(--f-1)); text-align: center; font-size: var(--f-0); padding-top: var(--s-1); }
#names b { display: block; font-weight: 400; color: var(--ink-4); }
#names .today, #names .today b { color: var(--leaf); font-weight: 700; }
.note { display: flex; align-items: baseline; gap: var(--s-3); margin-top: var(--s-3); }
.note input { flex: 1; padding-inline: 0; }`,
  js: String.raw`const $ = (id) => document.getElementById(id);
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SAY = ['', 'flat', 'low', 'fine', 'good', 'great'];
let back = 0, on = 13;

const dayAt = (i) => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate() - 13 + i - back * 14); };
const short = (d) => WEEK[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()];
const name = (i) => short(dayAt(i)) + ' ' + dayAt(i).getFullYear();
// "4, slept well" as a height and a word.
function read(i) {
  const m = /^([1-5])(?:\s*,\s*(.*))?$/.exec(block.get(name(i)));
  return m ? { n: +m[1], said: m[2] || '' } : { n: 0, said: '' };
}
function write(i, n, said) {
  block.set(name(i), n ? n + (said ? ', ' + said : '') : null);
}

for (let i = 0; i < 14; i++) {
  const d = document.createElement('div');
  d.tabIndex = 0;
  d.setAttribute('role', 'slider');
  d.setAttribute('aria-valuemin', 0);
  d.setAttribute('aria-valuemax', 5);
  d.addEventListener('click', (e) => {
    const n = Math.max(1, Math.min(5, 5 - Math.floor(((e.clientY - d.getBoundingClientRect().top) / d.offsetHeight) * 5)));
    on = i;
    const was = read(i);
    write(i, was.n === n ? 0 : n, was.said);
    draw();
  });
  d.addEventListener('focus', () => { on = i; draw(); });
  d.addEventListener('keydown', (e) => {
    const by = { ArrowUp: 1, ArrowDown: -1 }[e.key];
    const side = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (side) { e.preventDefault(); const to = $('days').children[i + side]; if (to) to.focus(); return; }
    const to = by ? read(i).n + by : /^[0-5]$/.test(e.key) ? +e.key : null;
    if (to === null) return;
    e.preventDefault();
    write(i, Math.max(0, Math.min(5, to)), read(i).said);
  });
  $('days').append(d);
  $('names').append(document.createElement('span'));
}

function draw() {
  $('about').value = block.get('About');
  const all = [];
  let line = '', last = null;
  for (let i = 0; i < 14; i++) {
    const { n, said } = read(i), d = $('days').children[i], top = 5 - n + 0.5;
    if (n) {
      all.push(n);
      // Days next to each other are joined; a day that was missed leaves a gap.
      line += (last === i - 1 && line ? 'L' : 'M') + (i + 0.5) + ' ' + top;
      last = i;
      const dot = d.firstChild || d.appendChild(document.createElement('i'));
      dot.style.top = top * 20 + '%';
    } else d.replaceChildren();
    d.className = 'day' + (!back && i === 13 ? ' today' : '') + (i === on ? ' on' : '');
    d.title = short(dayAt(i)) + (n ? ', ' + SAY[n] + (said ? ': ' + said : '') : '');
    d.setAttribute('aria-label', short(dayAt(i)));
    d.setAttribute('aria-valuenow', n);
    d.setAttribute('aria-valuetext', n ? SAY[n] : 'nothing yet');
    const b = document.createElement('b');
    b.textContent = dayAt(i).getDate();
    $('names').children[i].replaceChildren(WEEK[dayAt(i).getDay()][0], b);
    $('names').children[i].className = !back && i === 13 ? 'today' : '';
  }
  $('line').setAttribute('d', line);
  $('on').disabled = back === 0;
  $('sum').textContent = all.length > 1 ? (all.reduce((s, n) => s + n, 0) / all.length).toFixed(1) + ' over ' + all.length + ' days' : '';
  const here = read(on);
  $('day').textContent = short(dayAt(on)) + (here.n ? ', ' + SAY[here.n] : '');
  $('said').value = here.said;
  $('said').disabled = !here.n;
  $('said').placeholder = here.n ? 'A word about it' : 'Press the chart to say how it was';
}

$('about').addEventListener('change', (e) => block.set('About', e.target.value));
$('said').addEventListener('change', (e) => write(on, read(on).n, e.target.value.trim()));
$('back').addEventListener('click', () => { back++; draw(); });
$('on').addEventListener('click', () => { back = Math.max(0, back - 1); draw(); });
block.onChange(draw);`,
};
