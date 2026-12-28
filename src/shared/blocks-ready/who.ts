import type { BlockCode } from '../block-note';

export const who: BlockCode = {
  html: `<p id="sum" role="status"></p>
<ul id="all"></ul>
<div class="more"><input id="more" class="plain" aria-label="Add something" placeholder="Add something to bring"></div>
<datalist id="people"></datalist>
<p class="fact" id="each"></p>`,
  css: `#sum { font: 600 var(--f-4)/1.4 var(--head); margin-bottom: var(--s-2); }
ul { list-style: none; margin: 0; padding: 0; }
li { display: grid; grid-template-columns: 26px minmax(0, 3fr) minmax(0, 2fr); align-items: center; gap: var(--s-2); min-height: 40px; border-top: 1px solid var(--rule-2); }
li input { width: 100%; padding-inline: 0; }
li .who { font-family: var(--head); font-size: var(--f-2); }
li .who::placeholder { color: var(--red); }
.tick { width: 20px; height: 20px; min-height: 0; padding: 0; border-color: var(--ink-3); display: grid; place-items: center; }
.tick svg { width: 13px; height: 13px; fill: none; stroke: var(--on-leaf); stroke-width: 2.4; stroke-dasharray: 20; stroke-dashoffset: 20; transition: stroke-dashoffset var(--slow) var(--settle); }
.tick[aria-pressed='true'] { background: var(--leaf); border-color: var(--leaf); }
.tick[aria-pressed='true'] svg { stroke-dashoffset: 0; }
li.done .what { color: var(--ink-3); text-decoration: line-through; text-decoration-color: var(--rule); }
.more { border-top: 1px solid var(--rule-2); padding: var(--s-1) 0 0 calc(26px + var(--s-2)); }
#more { width: 100%; padding-inline: 0; }
#each { margin-top: var(--s-2); }`,
  js: String.raw`const $ = (id) => document.getElementById(id);
const TICK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.4 3.4L13 4.6"/></svg>';

// "Nadia, done" as a person and whether it is.
function all() {
  return block.lines().map(([what, value]) => {
    const done = /(?:^|,\s*)done$/i.test(value);
    return { what, done, who: (done ? value.replace(/(?:^|,\s*)done$/i, '') : value).trim() };
  });
}
const write = (x) => block.set(x.what, [x.who, x.done && 'done'].filter(Boolean).join(', '));

function draw() {
  const list = all(), rows = $('all');
  while (rows.children.length > list.length) rows.lastChild.remove();
  list.forEach((x, i) => {
    let li = rows.children[i];
    if (!li) {
      li = document.createElement('li');
      li.innerHTML = '<button class="tick">' + TICK + '</button><input class="plain what" title="Clear it to take it out"><input class="plain who" list="people" placeholder="Who?">';
      const [tick, what, who] = li.children;
      tick.addEventListener('click', () => { const now = all()[i]; write({ ...now, done: !now.done }); });
      what.addEventListener('change', () => { const was = all()[i].what; if (what.value.trim()) block.rename(was, what.value); else block.set(was, null); });
      who.addEventListener('change', () => write({ ...all()[i], who: who.value.trim() }));
      rows.append(li);
    }
    const [tick, what, who] = li.children;
    li.className = x.done ? 'done' : '';
    tick.setAttribute('aria-pressed', x.done);
    tick.setAttribute('aria-label', x.what + ' is done');
    what.value = x.what;
    what.setAttribute('aria-label', 'What');
    who.value = x.who;
    who.placeholder = x.done ? '' : 'Who?';
    who.setAttribute('aria-label', 'Who has ' + x.what);
  });
  // What is done needs nobody, whether or not a name was put to it.
  const open = list.filter((x) => !x.who && !x.done).length;
  $('sum').textContent = !list.length ? 'Nothing on the list yet' : open === 0 ? (list.every((x) => x.done) ? 'All of it is done' : list.every((x) => x.who) ? 'Everything has somebody' : 'Nothing else needs somebody') : open === list.length ? 'Nobody has anything yet' : open + (open === 1 ? ' still needs somebody' : ' still need somebody');
  const count = new Map();
  for (const x of list) if (x.who) count.set(x.who, (count.get(x.who) || 0) + 1);
  $('people').replaceChildren(...[...count.keys()].map((n) => Object.assign(document.createElement('option'), { value: n })));
  $('each').textContent = count.size > 1 ? [...count].sort((a, b) => b[1] - a[1]).map(([n, c]) => n + ' ' + c).join(', ') : '';
}

$('more').addEventListener('change', (e) => {
  const what = e.target.value.trim();
  e.target.value = '';
  if (what && !all().some((x) => x.what.toLowerCase() === what.toLowerCase())) block.set(what, '');
});
block.onChange(draw);`,
};
