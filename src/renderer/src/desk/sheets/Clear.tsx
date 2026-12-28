// A clear desk, when neither Today nor a page chosen to open on stands there (desk/stand.ts): what was open last.

import { useMemo } from 'react';
import * as A from '../../state/actions';
import { getWorkspace } from '../../state/layout';
import { newNoteOfType } from '../../state/noteTypes';
import { useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { Btn, Row, Rows, SheetPage } from '../kit/parts';

export function ClearSheet({ tab }: { tab: TabState }) {
  const canEdit = useApp((s) => s.canEdit);
  const files = useApp((s) => s.files);
  const last = useMemo(() => getWorkspace().recent.filter((p) => files.some((f) => f.rel === p)).slice(0, 8), [files]);
  return (
    <SheetPage tab={tab} room="narrow" title="A clear desk" lede={last.length ? 'Open one of the last few, or start something.' : 'Start something, or find it on the line below.'} acts={<Btn kind="main" disabled={!canEdit} onClick={() => void newNoteOfType()}>New note</Btn>}>
      <Rows name="Open last">{last.map((p) => <Row key={p} name={A.displayName(p)} onOpen={(e) => A.openPath(p, { where: A.whereOf(e) })} />)}</Rows>
    </SheetPage>
  );
}
