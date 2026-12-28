// Figures: what / offers.

import type { SlashItem } from '../../editor/slash';
import { runCommand } from '../../state/commands';

const later = (id: string) => () => void setTimeout(() => runCommand(id), 0);

export const FIGURE_SLASH: SlashItem[] = [
  {
    label: 'Drawing', picker: true,
    detail: 'A plan, a chart, a diagram or a matrix',
    about: 'Choose from every kind there is, drawn. Its words are a small table you can read anywhere.',
    keywords: 'figure gantt timeline risk matrix raci roadmap network architecture flow swimlane sankey waterfall funnel chart bars tree org sequence quadrant scorecard numbers kpi board rack technical schematic',
    previewHtml: '<div class="nv-slash-chart" aria-hidden="true"><i style="height:30%"></i><i style="height:55%"></i><i style="height:80%"></i><i style="height:100%"></i></div>',
    command: 'figure:add',
    run: later('figure:add'),
  },
];
