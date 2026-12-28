// Figures: drawn on a page being read, on paper and in a preview.

export async function fillFigure(root: HTMLElement, _depth: number): Promise<void> {
  const figs = root.querySelectorAll<HTMLElement>('figure.x-fig[data-src]:not([data-drawn])');
  if (!figs.length) return;
  const m = await import('./live');
  await Promise.all([...figs].map((f) => ((f.dataset.drawn = '1'), m.live(f, f.dataset.src ?? '', f.dataset.info ?? ''))));
}
