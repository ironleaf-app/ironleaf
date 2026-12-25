// The folders a canvas or a drawing is in, and its name, which can be typed over.

import { useState } from 'react';
import { isEnterKey } from '../../../lib/enterKey';
import * as A from '../../../state/actions';
import { openNotesFolder } from '../../../state/noteTypes';
import { Crumbs } from '../../../views/ViewHeader';

function Name({ path, canEdit }: { path: string; canEdit: boolean }) {
  const [on, setOn] = useState(false);
  const name = A.titleOf(path);
  const save = (next: string) => {
    setOn(false);
    if (next.trim() && next.trim() !== name) void A.renamePath(path, next.trim());
  };
  if (!on) return <h1><button type="button" className="cv-title" disabled={!canEdit} title="Rename it" onClick={() => setOn(true)}>{name}</button></h1>;
  return <input className="d-inplace cv-title" autoFocus defaultValue={name} aria-label="Its name" onFocus={(e) => e.target.select()} onBlur={(e) => save(e.target.value)} onKeyDown={(e) => {
    e.stopPropagation();
    if (e.key === 'Escape') e.currentTarget.value = name;
    if (isEnterKey(e) || e.key === 'Escape') e.currentTarget.blur();
  }} />;
}

export function Way({ path, canEdit }: { path: string; canEdit: boolean }) {
  const folders = path.split('/').slice(0, -1);
  return <Crumbs trail={folders.map((label, i) => ({ key: `${i}${label}`, label, title: `Open ${label}`, onClick: () => openNotesFolder(folders.slice(0, i + 1).join('/')) }))} here={<Name path={path} canEdit={canEdit} />} />;
}
