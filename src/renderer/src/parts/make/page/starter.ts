// What a new block starts as: small, working, and short enough to read whole.

import type { BlockNote } from '../../../../../shared/block-note';

export const STARTER: BlockNote = {
  about: 'Counts something.',
  starts: 'What: Coffees\nCount: 0',
  html: `<p id="what"></p>
<output id="count"></output>
<button id="more" class="main">One more</button>
<button id="less" class="quiet">Take one away</button>`,
  css: `#what { color: var(--ink-2); }
#count { display: block; font: 600 var(--f-7)/1.2 var(--head); margin-bottom: var(--s-2); }`,
  js: `const $ = (id) => document.getElementById(id);

// block.get reads one of its lines, block.set changes it.
const count = () => Number(block.get('Count', 0));

$('more').onclick = () => block.set('Count', count() + 1);
$('less').onclick = () => block.set('Count', Math.max(0, count() - 1));

// Runs now, and again whenever its lines change.
block.onChange(() => {
  $('what').textContent = block.get('What', 'Coffees');
  $('count').textContent = count();
});`,
};
