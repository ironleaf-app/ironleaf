// A save that couldn't land as usual: the note changed somewhere else (both are kept), or it was moved or deleted (these
// words are still here). Ironleaf never loses an edit, so the choice is made here.

import { Btn } from '../desk/kit/parts';
import { openPath } from '../state/actions';
import { docs, useDocNotice } from '../state/docs';
import { setWorkspace } from '../state/layout';
import * as W from '../state/workspace';

export function SaveNoticeBar({ path, tabId }: { path: string; tabId: string }) {
  const notice = useDocNotice(path);
  if (!notice) return null;
  if (notice.kind === 'conflict')
    return (
      <div className="n-bar nv-protected" role="alert">
        <p title={notice.copy}>This note changed somewhere else. Both are kept: yours is in “{notice.copy.split('/').pop() ?? notice.copy}”.</p>
        <Btn kind="quiet" title="Open your copy beside this note" onClick={() => openPath(notice.copy, { where: 'right' })}>Show both</Btn>
        <Btn kind="quiet" title="Take the other change; your copy stays beside the note" onClick={() => void docs.resolveConflict(path, 'theirs')}>Use theirs</Btn>
        <Btn kind="main" title="Save your words over the other change" onClick={() => void docs.resolveConflict(path, 'mine')}>Keep mine</Btn>
      </div>
    );
  return (
    <div className="n-bar nv-protected" role="alert">
      <p>This note was moved or deleted somewhere else. Your words are still here.</p>
      <Btn
        kind="quiet"
        title="Let these words go and put the sheet away (a copy stays in earlier versions)"
        onClick={() => {
          docs.forget(path);
          setWorkspace((ws) => W.closeTab(ws, tabId));
        }}
      >
        Let them go
      </Btn>
      <Btn kind="main" title="Write these words back where the note was" onClick={() => void docs.bringBack(path)}>Bring it back</Btn>
    </div>
  );
}
