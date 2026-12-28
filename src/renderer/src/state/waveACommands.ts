// Wave A's commands (3.1): outline mode, comments, writing in place, the mind map, media time stamps and citations.
// Kept in one list so state/commands.ts takes them in one line.

import type { EditorView } from '@codemirror/view';
import type { Command, CommandContext } from './commands';
import { getState } from './store';
import { WRITE_ACTIONS } from '../../../shared/write-in-place';

const withView = (fn: (view: EditorView, path: string) => unknown) => (ctx: CommandContext) => {
  if (!ctx.view || !ctx.path) return;
  fn(ctx.view, ctx.path);
  ctx.view.focus();
};

export const WAVE_A_COMMANDS: Command[] = [
  { id: 'outline-mode', name: 'Outline mode for this note: on or off', hotkey: 'Mod+Alt+O', icon: 'list', editor: true, run: withView((v, p) => void import('../editor/outliner').then((m) => m.toggleOutline(v, p))) },
  { id: 'outline-zoom-in', name: 'Zoom in to this bullet', icon: 'zoomIn', editor: true, run: withView((v) => void import('../editor/outliner').then((m) => m.zoomIn(v))) },
  { id: 'outline-zoom-out', name: 'Zoom back out of this bullet', icon: 'zoomOut', editor: true, run: withView((v) => void import('../editor/outliner').then((m) => m.zoomOut(v))) },
  { id: 'comment-add', name: 'Comment on the selection', hotkey: 'Mod+Alt+M', icon: 'chat', editor: true, when: () => getState().canEdit, run: withView((v, p) => void import('./comments').then((m) => m.commentOnSelection(v, p))) },
  { id: 'comments-panel', name: 'Show comments on this note', icon: 'chat', note: true, run: (c) => c.path && void import('./comments').then((m) => m.openCommentsPanel(c.path!)) },
  ...WRITE_ACTIONS.map(
    (a): Command => ({ id: `write-${a.id}`, name: `Writing: ${a.label.toLowerCase()} (the selection)`, icon: 'sparkle', editor: true, outward: true, when: () => getState().canEdit, run: withView((v, p) => void import('../editor/writeInPlace').then((m) => m.writeInPlace(v, p, a.id))) }),
  ),
  { id: 'mind-map', name: 'Open this note as a mind map', icon: 'graph', note: true, run: (c) => c.path && void import('./mindMap').then((m) => m.openMindMap(c.tab.id, c.path!)) },
  { id: 'media-timestamp', name: 'Insert the player’s time stamp', hotkey: 'Mod+Alt+T', icon: 'clock', editor: true, run: withView((v) => void import('../editor/mediaEmbed').then((m) => m.insertTimestamp(v))) },
  { id: 'cite', name: 'Insert a citation…', icon: 'quote', editor: true, run: withView((v) => void import('../editor/citations').then((m) => m.startCitation(v))) },
  { id: 'bibliography', name: 'Insert a bibliography', icon: 'book', editor: true, run: withView((v) => void import('../editor/citations').then((m) => m.insertBibliography(v))) },
];
