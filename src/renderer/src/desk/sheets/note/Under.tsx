// The pages that sit under this one, at its foot. The way back up is in the sheet's bar.

import { useMemo } from 'react';
import { pagesUnder } from '../../../../../shared/page-tree';
import * as A from '../../../state/actions';
import { useApp } from '../../../state/store';
import { saidTitle } from '../../work/notes';
import { Btn, Part, Row, Rows } from '../../kit/parts';

export function Under({ path, canEdit }: { path: string; canEdit: boolean }) {
  const notes = useApp((s) => s.notes);
  const under = useMemo(() => pagesUnder(path, notes), [path, notes]);
  if (!under.length) return null;
  return (
    <Part name="Pages under this one" count={under.length} acts={canEdit && <Btn kind="quiet" onClick={() => void A.newPageUnder(path)}>New page</Btn>}>
      <Rows name="Pages under this one">
        {under.map((n) => <Row key={n.path} name={saidTitle(n.title)} onOpen={(e) => A.openPath(n.path, { where: A.whereOf(e) })} />)}
      </Rows>
    </Part>
  );
}
