// Figures: what the line, the keys and the menus run.

import type { Command } from '../../state/commands';

const choose = (): void => void Promise.all([import('../../state/modals'), import('../../state/commands')]).then(([m, c]) => {
  if (!c.wordsView()) return;
  m.openModal({
    kind: 'figures',
    done: (kind) => void Promise.all([import('../../../../shared/figure'), import('../../editor/commands')]).then(([f, e]) => {
      const view = c.wordsView();
      const block = f.figureBlock(kind, f.FIGURE_SAMPLES[kind]);
      const at = view?.state.selection.main;
      if (view && at) e.insertBlock(view, `${block}\n`, block.length + 1, at.from !== at.to);
    }),
  });
});

export const FIGURE_COMMANDS: Command[] = [
  { id: 'figure:add', name: 'Add a drawing', keywords: 'figure gantt timeline risk matrix raci roadmap network architecture diagram flow swimlane sankey waterfall funnel chart bars tree org sequence quadrant scorecard kpi rack schematic', icon: 'flow', editor: true, run: choose },
];

/** The ones the toolbar's Insert offers, by id. */
export const FIGURE_INSERTS: string[] = ['figure:add'];
