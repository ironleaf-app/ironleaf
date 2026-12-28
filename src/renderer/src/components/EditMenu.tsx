// Right-click in a note, a field or a page: spelling suggestions, cut, copy and paste, and in a note the formatting,
// paragraph kinds and things to insert. Places that have their own menu (the file list, tabs, canvas) keep theirs.

import { useEffect } from 'react';
import { TEXT_COLOURS } from '../../../shared/text-style';
import { numberAt } from '../../../shared/number-names';
import { highlightWith } from '../editor/looks';
import { deskOf } from '../editor/tableDesk';
import { HIGHLIGHT_COLOURS } from '../lib/highlights';
import { COMMANDS, hotkeyOf, runCommand, wordsView } from '../state/commands';
import { prefs } from '../state/store';
import type { EditContext } from '../../../preload';
import { lineItems } from '../parts/story/commands';
import { openMenu, type MenuItem } from './Menu';

/** Commands as rows of a menu, each with the keys it has now; null draws a line. */
const of = (...ids: (string | null)[]): MenuItem[] =>
  ids.flatMap((id): MenuItem[] => {
    if (!id) return [{ separator: true }];
    const c = COMMANDS.find((x) => x.id === id);
    return c ? [{ label: c.name.replace(/^Line spacing: (.)/, (_m, x: string) => `Spacing ${x}`), icon: c.icon, hotkey: hotkeyOf(c), run: () => runCommand(id) }] : [];
  });

/** The caret is on a number, or one is chosen. */
const figureHere = (): boolean => {
  const view = wordsView();
  if (!view) return false;
  const { from, to } = view.state.selection.main;
  const line = view.state.doc.lineAt(from);
  return to <= line.to && !!numberAt(line.text, from - line.from, to - line.from);
};

export function EditMenuHost() {
  useEffect(() => {
    let last: { target: HTMLElement | null; x: number; y: number } = { target: null, x: 0, y: 0 };
    const remember = (e: MouseEvent) => {
      last = { target: e.target as HTMLElement | null, x: e.clientX, y: e.clientY };
    };
    window.addEventListener('contextmenu', remember, true);
    const off = window.nv.on.editContext((info: EditContext) => {
      const inNote = !!last.target?.closest('.note-editor .cm-content');
      const at = { clientX: last.x, clientY: last.y };
      const items: MenuItem[] = [];
      if (info.misspelled) {
        if (info.suggestions.length) for (const word of info.suggestions) items.push({ label: word, run: () => void window.nv.window.edit('replace-misspelling', word) });
        else items.push({ label: 'No suggestions', disabled: true });
        items.push({ label: `Add “${info.misspelled}” to the dictionary`, icon: 'book', run: () => void window.nv.window.edit('add-word', info.misspelled) });
        items.push({ separator: true });
      }
      if (info.editable) {
        items.push(
          { label: 'Cut', icon: 'scissors', hotkey: 'Mod+X', disabled: !info.canCut, run: () => void window.nv.window.edit('cut') },
          { label: 'Copy', icon: 'copy', hotkey: 'Mod+C', disabled: !info.canCopy, run: () => void window.nv.window.edit('copy') },
          { label: 'Paste', hotkey: 'Mod+V', disabled: !info.canPaste, run: () => void window.nv.window.edit('paste') },
          { label: 'Paste as plain text', hotkey: 'Mod+Shift+V', disabled: !info.canPaste, run: () => void window.nv.window.edit('paste-plain') },
          { label: 'Select all', hotkey: 'Mod+A', run: () => void window.nv.window.edit('select-all') },
        );
      } else if (info.selection) {
        items.push({ label: 'Copy', icon: 'copy', hotkey: 'Mod+C', run: () => void window.nv.window.edit('copy') });
      }
      if (inNote && prefs().rightTools) {
        items.push(
          { separator: true },
          { label: 'Words', icon: 'bold', submenu: of('bold', 'italic', 'underline', 'strike', 'inline-code', null, 'bigger-words', 'smaller-words', null, 'copy-look', 'clear-looks', 'comment') },
          { label: 'Text colour', icon: 'inkA', submenu: of(...TEXT_COLOURS.map((c) => `text-${c.id}`), null, 'text-default').map((i) => ('label' in i ? { ...i, label: i.label.replace(/^Text colour: /, '').replace(/^./, (x) => x.toUpperCase()), icon: undefined } : i)) },
          { label: 'Highlight', icon: 'highlight', submenu: HIGHLIGHT_COLOURS.map((c) => ({ label: c.label, run: () => { const view = wordsView(); if (view) highlightWith(view, c.id); } })) },
          { label: 'Line', icon: 'heading', submenu: of('heading-1', 'heading-2', 'heading-3', 'paragraph', 'quote', 'small-print', null, 'bullets', 'numbers', 'task') },
          { label: 'Line up', icon: 'alignLeft', submenu: of('align-left', 'align-center', 'align-right', 'align-justify', null, 'lines-usual', 'lines-close', 'lines-half', 'lines-double') },
          { label: 'Insert', icon: 'plus', submenu: of('link', 'link-note', 'picture-pc', 'table', null, 'divider', 'page-break', 'contents-list', 'fold-section', 'callout', null, 'date', 'footnote', 'code-block', 'math-block', null, 'insert-template', 'synced-block') },
          ...of('pen', 'pen-ring'),
        );
        if (figureHere()) items.push(...of('sums:number'));
        const table = deskOf(last.target)?.items();
        if (table?.length) items.push({ label: 'Table', icon: 'table', submenu: table });
        if (info.selection)
          items.push(
            { separator: true },
            { label: 'Move the selection to a new note', icon: 'scissors', run: () => runCommand('extract') },
            { label: 'Make the selection a synced block', icon: 'copy', run: () => runCommand('make-synced-block') },
            { label: 'Lay out in columns', icon: 'splitRight', submenu: [{ label: '2 columns', run: () => runCommand('columns-2') }, { label: '3 columns', run: () => runCommand('columns-3') }, { label: '4 columns', run: () => runCommand('columns-4') }] },
          );
      }
      items.push(...lineItems(last.target, last.x, last.y));
      if (info.link && /^https?:/i.test(info.link)) items.push({ separator: true }, { label: 'Open the link', icon: 'external', run: () => window.open(info.link, '_blank') }, { label: 'Copy the link', icon: 'copy', run: () => void navigator.clipboard.writeText(info.link) });
      if (items.length) openMenu(at, items);
    });
    return () => {
      window.removeEventListener('contextmenu', remember, true);
      off();
    };
  }, []);
  return null;
}
