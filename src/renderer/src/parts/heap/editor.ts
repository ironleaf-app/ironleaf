// A large paste into a note is read as it lands, off to one side: when it holds something to do, a day or an amount, that is
// said once under the page. The words themselves go in as any paste does. What is copied out of the notes is the person's own.

import type { Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { isHeap } from '../../../../shared/heap/size';
import { isPrivatePath } from '../../../../shared/private';
import type { EditorPlace } from '../types';
import { setPasted } from './open';

const same = (s: string): string => s.replace(/\s+/g, '').slice(0, 4000);
let own = '';
const copying = (_e: ClipboardEvent, view: EditorView) => { own = same(view.state.selection.ranges.map((r) => view.state.sliceDoc(r.from, r.to)).join('\n')); };

export function heapEditor(at: EditorPlace): Extension {
  if (!at.path || !at.tab || isPrivatePath(at.path)) return [];
  return EditorView.domEventObservers({
    copy: copying,
    cut: copying,
    paste: (e) => {
      const text = e.clipboardData?.getData('text/plain') ?? '';
      if (!isHeap(text) || same(text) === own) return;
      // After the paste itself: nothing waits for this.
      setTimeout(() => void Promise.all([import('./read'), import('../../../../shared/heap/apart')]).then(([{ readHeap }, { holds }]) => {
        const says = holds(readHeap(text, at.path));
        if (says) setPasted({ at: at.path, text, says });
      }).catch(() => undefined), 60);
    },
  });
}
