import type { BlockCode } from '../block-note';

export const score: BlockCode = {
  html: `<div id="all"></div>
<div class="foot"><button class="quiet" id="more">Add somebody</button><button class="quiet" id="again">Back to nothing</button><label class="fact">Play to <input id="to" class="plain" inputmode="numeric" placeholder="any" aria-label="Play to"></label><span class="fact" id="says" role="status"></span></div>`,
  css: `#all { display: grid; grid-template-columns: repeat(auto-fit, minmax(132px, 1fr)); gap: var(--s-4); }
.one { min-width: 0; padding-top: var(--s-2); border-top: 2px solid var(--rule); transition: border-color var(--fast); }
.one.best { border-color: var(--leaf); }
.one input { width: 100%; font: 500 var(--f-3)/1.4 var(--prose); padding-inline: 0; }
.n { display: block; width: 100%; height: calc(var(--f-7) * 2); overflow: hidden; padding: 0; border: 0; text-align: start; font: 600 calc(var(--f-7) * 1.7)/1.15 var(--head); color: var(--ink); user-select: none; touch-action: manipulation; }
.n span { display: inline-block; }
.best .n { color: var(--leaf); }
.by { display: flex; gap: var(--s-1); }
.by button { flex: 1; max-width: 64px; font-size: var(--f-4); line-height: 1; }
.foot { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-1) var(--s-4); margin-top: var(--s-3); }
.foot button { padding-inline: 0; }
#to { width: 3.2em; font: inherit; color: var(--ink); }
#says { margin-inline-start: auto; color: var(--ink-2); }`,
  js: String.raw`const $ = (id) => document.getElementById(id);
const OWN = ['play to'];
const people = () => block.lines().filter(([n]) => !OWN.includes(n.toLowerCase())).map(([name, v]) => ({ name, n: Number(v) || 0 }));
const add = (name, by) => block.set(name, (Number(block.get(name)) || 0) + by);

function draw() {
  const all = people();
  const top = Math.max(...all.map((p) => p.n));
  const best = all.filter((p) => p.n === top);
  const to = Number(block.get('Play to')) || 0;
  const box = $('all');
  while (box.children.length > all.length) box.lastChild.remove();
  all.forEach((p, i) => {
    let one = box.children[i];
    if (!one) {
      one = document.createElement('div');
      one.innerHTML = '<input class="plain" title="Clear the name to take them out"><button class="n"><span></span></button><div class="by"><button>−</button><button>+</button></div>';
      const [name, n, less, plus] = one.querySelectorAll('input, button');
      name.addEventListener('change', () => { const was = people()[i].name; if (name.value.trim()) block.rename(was, name.value); else block.set(was, null); });
      n.addEventListener('click', () => add(people()[i].name, 1));
      less.addEventListener('click', () => add(people()[i].name, -1));
      plus.addEventListener('click', () => add(people()[i].name, 1));
      box.append(one);
    }
    one.className = best.length === 1 && best[0] === p && all.length > 1 ? 'one best' : 'one';
    const [name, n, less, plus] = one.querySelectorAll('input, button');
    name.value = p.name;
    name.setAttribute('aria-label', 'Name');
    n.setAttribute('aria-label', p.name + ' has ' + p.n + '. Press to add one');
    less.setAttribute('aria-label', 'Take one from ' + p.name);
    plus.setAttribute('aria-label', 'Add one to ' + p.name);
    const was = n.firstChild.textContent;
    if (was === String(p.n)) return;
    n.firstChild.textContent = p.n;
    if (was && !block.calm) n.firstChild.animate([{ transform: 'translateY(' + (p.n > was ? 36 : -36) + '%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'cubic-bezier(.2,.8,.25,1)' });
  });
  $('to').value = to || '';
  $('says').textContent = all.length < 2 ? '' : to && top >= to && best.length === 1 ? best[0].name + ' wins' : best.length === all.length ? 'All level' : best.length > 1 ? best.map((p) => p.name).join(' and ') + ' are level' : best[0].name + ' ahead by ' + (top - Math.max(...all.filter((p) => p !== best[0]).map((p) => p.n)));
}

$('more').addEventListener('click', () => {
  const taken = people().map((p) => p.name.toLowerCase());
  let n = taken.length + 1;
  while (taken.includes('player ' + n)) n++;
  block.set('Player ' + n, 0);
  setTimeout(() => { const names = document.querySelectorAll('.one input'); const last = names[names.length - 1]; last.focus(); last.select(); });
});
$('again').addEventListener('click', () => people().forEach((p) => block.set(p.name, 0)));
$('to').addEventListener('change', (e) => block.set('Play to', Number(e.target.value) || null));
block.onChange(draw);`,
};
