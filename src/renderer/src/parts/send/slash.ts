// A note sent as one file and taken back in pencil: what / offers.

import type { SlashItem } from '../../editor/slash';
import { putMark } from './put';

export const SEND_SLASH: SlashItem[] = [
  { label: 'A place to fill in', detail: 'For somebody else to answer', about: 'Send the note as a page, and they type here. With the cursor in it, choose a number, a day, yes or no, or a choice.', keywords: 'gap blank form field question answer questionnaire sign fill', preview: 'Your phone number: [ your phone number ]', command: 'send-gap', run: (v) => putMark(v, 'words') },
  { label: 'A choice to fill in', detail: 'One of several, for them to pick', about: 'Type the choices with a / between them.', keywords: 'gap form choose option radio poll vote pick one of yes no', preview: 'Paid by [ card / bank transfer / cash ]', run: (v) => putMark(v, 'one') },
];
