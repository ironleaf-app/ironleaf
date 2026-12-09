// Wave A's parts of a note's page (3.1): the Comments panel beside it (#3) and the mind map over it (#18). NoteView
// places this once, beside the note's column.

import { useSyncExternalStore } from 'react';
import { MindMapView } from '../views/MindMapView';
import { closeMindMap, useMindMap } from '../state/mindMap';
import { CommentsPanel } from './CommentsPanel';
import { docs } from '../state/docs';
import { editorsOf } from '../state/layout';

export function WaveANoteParts({ tabId, path, title, onJump }: { tabId: string; path: string; title: string; onJump(line: number): void }) {
  const mapOpen = useMindMap(tabId, path);
  // The map follows the note's words as they change.
  const text = useSyncExternalStore(
    (fn) => docs.onText((p) => p === path && fn()),
    // The open editor's words first (always current), then the saved copy.
    () => (mapOpen ? editorsOf(path)[0]?.view()?.state.doc.toString() ?? docs.text(path) ?? '' : ''),
  );
  return (
    <>
      <CommentsPanel path={path} />
      {mapOpen && (
        <MindMapView
          path={path}
          title={title}
          text={text}
          onJump={(line) => {
            closeMindMap();
            requestAnimationFrame(() => {
              onJump(line);
              // The cursor lands on that line too, so typing carries on right there.
              const view = editorsOf(path)[0]?.view();
              if (!view || line + 1 > view.state.doc.lines) return;
              view.dispatch({ selection: { anchor: view.state.doc.line(line + 1).to } });
              view.focus();
            });
          }}
        />
      )}
    </>
  );
}
