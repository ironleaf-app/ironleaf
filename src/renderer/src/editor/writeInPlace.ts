// Writing in place (3.1 wave A, #10): the selected words sent to the person's own model (Settings › Models) with the
// chosen action; the answer comes back as a suggested change in the note, the words going struck through and the new
// ones beside them, to keep or discard (editor/suggestions.ts). Nothing is written over until it is kept.

import type { EditorView } from '@codemirror/view';
import { WRITE_ACTIONS, type WriteActionId } from '../../../shared/write-in-place';
import { prompt } from '../components/Dialogs';
import { docs } from '../state/docs';
import { toast } from '../state/store';

let busy = false;
const LANG_KEY = 'nv-write-language';

export async function writeInPlace(view: EditorView, path: string, action: WriteActionId | string): Promise<void> {
  const choice = WRITE_ACTIONS.find((a) => a.id === action);
  if (!choice) return;
  if (busy) {
    toast('Still writing the last one…');
    return;
  }
  const sel = view.state.selection.main;
  let { from, to } = sel;
  if (from === to) {
    // Nothing selected: the paragraph (or list item) the cursor is in.
    const line = view.state.doc.lineAt(from);
    from = line.from;
    to = line.to;
  }
  if (!view.state.sliceDoc(from, to).trim()) {
    toast('Select the words first.');
    return;
  }
  // Taken before the language question, so a second request while it is open waits (3.1 review, 9 Dec 2026).
  busy = true;
  try {
    let language = 'English';
    if (choice.id === 'translate') {
      const askedOn = view.state.doc;
      let last = 'English';
      try {
        last = localStorage.getItem(LANG_KEY) || 'English';
      } catch {
        // Remembered for this session only.
      }
      const asked = await prompt('Translate into which language?', { value: last, placeholder: 'For example French, Māori or Japanese', ok: 'Translate' });
      if (!asked?.trim()) return;
      language = asked.trim();
      try {
        localStorage.setItem(LANG_KEY, language);
      } catch {
        // As above.
      }
      // The words moved while the question was open: the selection no longer points at them.
      if (view.state.doc !== askedOn) {
        toast('The note changed while you chose. Select the words again.');
        return;
      }
    }
    const text = docs.text(path) ?? view.state.doc.toString();
    // The editor's words are what the change is placed on (typing not saved yet included).
    const current = view.state.doc.toString() === text ? text : view.state.doc.toString();
    view.dom.classList.add('cm-nv-writing');
    toast(`${choice.label}…`);
    try {
      const out = await window.nv.writeInPlace(path, current, from, to, choice.id, language);
      if (out.error) toast(out.error);
      else if (!out.count) toast('The words came back the same.');
    } catch (e) {
      console.warn('writing in place', e);
      toast('The words couldn’t be written just now.');
    } finally {
      view.dom.classList.remove('cm-nv-writing');
    }
  } finally {
    busy = false;
  }
}
