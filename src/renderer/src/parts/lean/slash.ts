// What / offers from leaning back: the short version, put at the top of the note.

import type { SlashItem } from '../../editor/slash';

export const LEAN_SLASH: SlashItem[] = [
  {
    label: 'In short',
    detail: 'This note’s key lines, at its top',
    about: 'Your own lines, picked out and put under the note’s name. Do it again and the old ones are replaced.',
    keywords: 'summary tl;dr tldr short version lean back',
    preview: '> [!summary] In short\n> The van is booked for Friday.\n> - Sam brings the trestles',
    command: 'lean-top',
    run: () => void import('../../state/commands').then((c) => c.runCommand('lean-top')),
  },
];
