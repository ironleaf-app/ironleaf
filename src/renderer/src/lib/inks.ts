// The page's inks as they are now, for what is drawn rather than styled: charts and diagrams, on a canvas or in a picture.

const part = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
const between = (a: string, b: string) => `#${[0, 1, 2].map((i) => Math.round((part(a, i) + part(b, i)) / 2).toString(16).padStart(2, '0')).join('')}`;

export function inks(el: Element = document.documentElement) {
  const css = getComputedStyle(el);
  const v = (name: string) => css.getPropertyValue(name).trim();
  const pale = between(v('--ink-4'), v('--rule'));
  return {
    dark: document.documentElement.dataset.theme === 'dark',
    leaf: v('--leaf'),
    onLeaf: v('--on-leaf'),
    wash: v('--wash'),
    ink: v('--ink'),
    ink2: v('--ink-2'),
    ink3: v('--ink-3'),
    grey: v('--ink-4'),
    pale,
    rule: v('--rule'),
    faint: v('--rule-2'),
    sheet: v('--sheet'),
    sheet2: v('--sheet-2'),
    head: v('--head'),
    fact: v('--fact'),
    /** Greys for the run of it, the leaf for the one that matters: far enough apart for every eye. */
    steps: [v('--leaf'), v('--ink-4'), v('--ink'), pale, v('--ink-3'), v('--rule-2')],
  };
}
