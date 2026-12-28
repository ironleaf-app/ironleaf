// Working numbers, answers typed with =, graphs and solving: what comes alive on a drawn page once it is in the window.

/** A page being read. Paper, print, previews and earlier versions keep the drawing as it is. */
export function fillSums(root: HTMLElement, _depth: number): void {
  if (!root.closest('.reading-body, .cm-content')) return;
  if (root.querySelector('.x-sums-n')) void import('./hands').then((m) => m.hands());
  const figs = root.querySelectorAll<HTMLElement>('figure.x-sums-graph[data-src]');
  if (figs.length) void import('./graph').then((m) => figs.forEach((f) => m.live(f, f.dataset.src ?? '', {})));
}
