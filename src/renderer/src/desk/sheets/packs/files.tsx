// The files kept with a record: papers as lines, pictures as pictures, and the way to keep another.

import { useState } from 'react';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { fileUrl } from '../../../lib/resolve';
import * as A from '../../../state/actions';
import { useApp } from '../../../state/store';
import { Btn, Part, Row, Rows } from '../../kit/parts';

const PICTURE = /\.(png|jpe?g|gif|webp|avif|heic|bmp)$/i;
const OLD = /\b(old|expired|previous|superseded|archived?)\b/i;
export const fileName = (path: string) => path.split('/').pop() ?? path;

/** `none`: what belongs here, when there is nothing yet. */
export function Files({ name = 'Files', of, act = 'Keep a file with it', keep, none }: { name?: string; of: readonly string[]; act?: string; keep(): void; none: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const pictures = of.filter((f) => PICTURE.test(f));
  const papers = of.filter((f) => !PICTURE.test(f));
  const menu = (f: string) => (): MenuItem[] => [
    { label: 'Show in its folder', icon: 'folder', run: () => A.revealInExplorer(f) },
    { separator: true },
    { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(f) },
  ];
  return (
    <Part name={name} count={of.length || undefined} acts={canEdit && <Btn kind="quiet" onClick={keep}>{act}</Btn>}>
      {!of.length && <p className="d-said">{none}</p>}
      {papers.length > 0 && <Rows name={name}>{papers.map((f) => <Row key={f} name={fileName(f)} say={OLD.test(f) && 'Kept for reference'} onOpen={(e) => A.openPath(f, { where: A.whereOf(e) })} menu={menu(f)} />)}</Rows>}
      {pictures.length > 0 && <div className="ph-pictures">{pictures.map((f) => <Picture key={f} of={f} menu={menu(f)} />)}</div>}
    </Part>
  );
}

/** One whose file is gone, or that can't be drawn, says so by its name. */
function Picture({ of, menu }: { of: string; menu(): MenuItem[] }) {
  const [gone, setGone] = useState(false);
  return (
    <button type="button" title={fileName(of)} onClick={(e) => A.openPath(of, { where: A.whereOf(e) })} onContextMenu={(e) => (e.preventDefault(), openMenu(e, menu()))}>
      {gone ? <span className="d-count">{fileName(of)}</span> : <img src={fileUrl(of)} alt={fileName(of)} loading="lazy" onError={() => setGone(true)} />}
    </button>
  );
}
