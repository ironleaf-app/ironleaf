import type { BlockCode } from '../block-note';

export const loan: BlockCode = {
  html: `<div class="kinds" role="group" aria-label="Kind"><button class="quiet" id="loan">Loan</button><button class="quiet" id="save">Savings</button></div>
<div class="both">
  <div class="ask">
    <label for="amount" id="amount-is"></label><input id="amount" inputmode="decimal">
    <label for="rate">Interest a year</label><span><input id="rate" inputmode="decimal"> %</span><input id="rate-by" type="range" min="0" max="15" step="0.05" aria-label="Interest a year">
    <label for="years">Years</label><input id="years" inputmode="decimal"><input id="years-by" type="range" min="1" max="40" step="1" aria-label="Years">
    <label for="extra" id="extra-is"></label><input id="extra" inputmode="decimal">
  </div>
  <div class="tell">
    <p class="fact" id="big-is"></p>
    <output id="big"></output>
    <p id="more"></p>
    <div id="chart"><svg viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden="true"><path id="area"/><path id="edge"/><line id="at" y1="0" y2="100"/></svg></div>
    <p class="fact ends"><span id="first"></span><span id="here" role="status"></span><span id="last"></span></p>
  </div>
</div>`,
  css: `.kinds { display: flex; gap: var(--s-3); margin-bottom: var(--s-3); }
.kinds button { padding-inline: 0; }
.kinds button[aria-pressed='true'] { color: var(--leaf); border-bottom-color: var(--leaf); border-radius: 0; }
.both { display: grid; grid-template-columns: minmax(200px, 2fr) 3fr; gap: var(--s-5); }
.ask { display: grid; grid-template-columns: 1fr auto; align-items: baseline; align-content: start; gap: var(--s-2) var(--s-3); }
.ask label { color: var(--ink-2); }
.ask input:not([type=range]) { width: 6.6em; text-align: end; font-variant-numeric: tabular-nums; }
#rate { width: 4em !important; }
#years { width: 4em !important; justify-self: end; }
.ask input[type=range] { grid-column: 1 / -1; width: 100%; margin: 0 0 var(--s-2); height: 18px; }
#big { display: block; font: 600 calc(var(--f-7) * 1.15)/1.15 var(--head); color: var(--leaf); }
#more { color: var(--ink-2); min-height: 3em; margin-top: var(--s-1); }
#chart { height: 110px; margin-top: var(--s-2); border-bottom: 1px solid var(--ink-3); touch-action: pan-y; }
svg { display: block; width: 100%; height: 100%; }
#area { fill: var(--wash); }
#edge { fill: none; stroke: var(--leaf); stroke-width: 2; vector-effect: non-scaling-stroke; }
#at { stroke: var(--ink-3); vector-effect: non-scaling-stroke; opacity: 0; }
.ends { display: flex; justify-content: space-between; gap: var(--s-2); margin-top: var(--s-1); }
#here { color: var(--ink); text-align: center; }
@container block (width < 520px) { .both { grid-template-columns: 1fr; gap: var(--s-4); } }`,
  js: String.raw`const $ = (id) => document.getElementById(id);
const number = (words) => Math.max(0, Number(String(words).replace(/[^\d.]/g, '')) || 0);
const money = (n) => n.toLocaleString(block.locale, { style: 'currency', currency: 'AUD', currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0 });
let points = [];

const saving = () => /^sav/i.test(block.get('Kind'));
const asked = () => ({ amount: number(block.get('Amount')), rate: Math.min(100, number(block.get('Rate'))), years: Math.min(60, number(block.get('Years'))), extra: number(block.get('Extra each month')) });

// What is owed or saved at the end of each month, until it is paid off or the years are up.
function loanSum({ amount, rate, years, extra }) {
  const months = Math.max(1, Math.round(years * 12)), r = rate / 1200;
  const each = r ? (amount * r) / (1 - (1 + r) ** -months) : amount / months;
  const run = (pay) => {
    const left = [amount];
    let interest = 0;
    while (left[left.length - 1] > 0.5 && left.length <= 1200) {
      const now = left[left.length - 1];
      interest += now * r;
      left.push(Math.max(0, now + now * r - pay));
    }
    return { left, interest };
  };
  const plain = run(each), quick = extra ? run(each + extra) : plain;
  return { each, points: quick.left, interest: quick.interest, sooner: plain.left.length - quick.left.length, saved: plain.interest - quick.interest };
}
function savingSum({ amount, rate, years, extra }) {
  const kept = [amount], r = rate / 1200;
  for (let m = 0; m < Math.max(1, Math.round(years * 12)); m++) kept.push(kept[kept.length - 1] * (1 + r) + extra);
  return { points: kept, put: amount + extra * (kept.length - 1) };
}
const span = (months) => { const y = Math.floor(months / 12), m = months % 12; return [y && y + (y === 1 ? ' year' : ' years'), m && m + (m === 1 ? ' month' : ' months')].filter(Boolean).join(' '); };

function sum(a) {
  const kept = saving();
  if (kept) {
    const s = savingSum(a);
    points = s.points;
    const end = points[points.length - 1];
    $('big-is').textContent = 'After ' + span(points.length - 1) + ' you have';
    $('big').textContent = money(end);
    $('more').textContent = 'You put in ' + money(s.put) + '. Interest adds ' + money(end - s.put) + '.';
  } else {
    const s = loanSum(a);
    points = s.points;
    $('big-is').textContent = 'Each month';
    $('big').textContent = money(s.each + a.extra);
    $('more').textContent = money(s.interest) + ' interest in all.' + (a.extra && s.sooner > 0 ? ' The extra finishes it ' + span(s.sooner) + ' sooner and saves ' + money(s.saved) + '.' : '');
  }
  const top = Math.max(1, ...points), step = Math.max(1, Math.floor(points.length / 150));
  const some = points.filter((_, i) => i % step === 0 || i === points.length - 1);
  const line = some.map((v, i) => (i ? 'L' : 'M') + ((i / Math.max(1, some.length - 1)) * 300).toFixed(1) + ' ' + (98 - (v / top) * 94).toFixed(1)).join('');
  $('edge').setAttribute('d', line);
  $('area').setAttribute('d', line + 'L300 100L0 100Z');
  $('first').textContent = 'Now';
  $('last').textContent = span(points.length - 1);
}
function draw() {
  const a = asked(), kept = saving();
  $('loan').setAttribute('aria-pressed', !kept);
  $('save').setAttribute('aria-pressed', kept);
  $('amount-is').textContent = kept ? 'To start with' : 'Amount';
  $('extra-is').textContent = kept ? 'Put in each month' : 'Extra each month';
  $('amount').value = money(a.amount);
  $('extra').value = money(a.extra);
  for (const k of ['rate', 'years']) $(k).value = $(k + '-by').value = a[k];
  sum(a);
}

$('loan').addEventListener('click', () => block.set('Kind', 'Loan'));
$('save').addEventListener('click', () => block.set('Kind', 'Savings'));
for (const [id, name] of [['amount', 'Amount'], ['extra', 'Extra each month'], ['rate', 'Rate'], ['years', 'Years']]) {
  $(id).addEventListener('change', (e) => { block.set(name, number(e.target.value)); draw(); });
  $(id).addEventListener('focus', (e) => e.target.select());
}
for (const [id, name] of [['rate', 'Rate'], ['years', 'Years']]) {
  // Seen as it is dragged, and written once it is let go.
  $(id + '-by').addEventListener('input', (e) => { $(id).value = e.target.value; sum({ ...asked(), [id]: +e.target.value }); });
  $(id + '-by').addEventListener('change', (e) => block.set(name, e.target.value));
}
$('chart').addEventListener('pointermove', (e) => {
  const at = Math.max(0, Math.min(1, e.offsetX / $('chart').offsetWidth));
  const month = Math.round(at * (points.length - 1));
  $('at').setAttribute('x1', at * 300);
  $('at').setAttribute('x2', at * 300);
  $('at').style.opacity = 1;
  $('here').textContent = (month ? 'After ' + span(month) : 'Now') + ', ' + money(points[month]);
});
$('chart').addEventListener('pointerleave', () => { $('at').style.opacity = 0; $('here').textContent = ''; });
block.onChange(draw);`,
};
