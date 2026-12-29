// Meetings and long notes on a note's own sheet.

import { isPrivatePath } from '../../../../shared/private';
import type { NotePart } from '../types';
import { AgendaClock } from './AgendaClock';
import { AgainstBelow } from './GoesAgainst';
import { SummaryAbove } from './Summary';
import { askBeside } from './beside';

export const meetsNote: NotePart = {
  Says: SummaryAbove,
  Below: (at) => <><AgainstBelow {...at} /><AgendaClock {...at} /></>,
  menu: ({ path }) => ({ view: isPrivatePath(path) ? [] : [{ label: 'Beside another note, only what differs', icon: 'splitRight', run: () => void askBeside(path) }] }),
};
