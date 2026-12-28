// The note as a mind map, laid over its sheet while it is open: it follows the words as they change, and a branch goes
// to its line with the cursor there, so writing carries on from it.

import { useSyncExternalStore } from 'react';
import { docs } from '../../../state/docs';
import { editorsOf } from '../../../state/layout';
import { closeMindMap, useMindMap } from '../../../state/mindMap';
import { MindMapView } from '../../../views/MindMapView';

export function MindMap({ tabId, path, title, onJump }: { tabId: string; path: string; title: string; onJump(line: number): void }) {
  const open = useMindMap(tabId, path);
  const text = useSyncExternalStore(
    (fn) => docs.onText((p) => p === path && fn()),
    () => (open ? editorsOf(path)[0]?.view()?.state.doc.toString() ?? docs.text(path) ?? '' : ''),
  );
  const jump = (line: number) => {
    closeMindMap();
    requestAnimationFrame(() => {
      onJump(line);
      const view = editorsOf(path)[0]?.view();
      if (!view || line + 1 > view.state.doc.lines) return;
      view.dispatch({ selection: { anchor: view.state.doc.line(line + 1).to } });
      view.focus();
    });
  };
  return open && <MindMapView path={path} title={title} text={text} onJump={jump} />;
}
