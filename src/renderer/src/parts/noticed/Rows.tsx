// The lines that were noticed, a few at a time: what it is, what it stands on, the one thing to do about it.

import { useState } from 'react';
import { nameInLine } from '../../../../shared/notes-list';
import type { NoticedBy, On } from '../../../../shared/noticed';
import type { MenuItem } from '../../components/Menu';
import { Btn, Part, Row, Rows } from '../../desk/kit/parts';
import * as A from '../../state/actions';
import { act, notThis, notThisKind, useNoticed, useShown } from './noticed';

export function NoticedRow({ of, canEdit }: { of: NoticedBy; canEdit: boolean }) {
  const writes = (is: string) => is === 'put' || is === 'task' || is === 'slip' || is === 'checked' || is === 'like' || is === 'catch';
  const no = of.acts.find((a) => a.is === 'not');
  const [first, ...more] = of.acts.filter((a) => a !== no && (canEdit || !writes(a.is)));
  const from = of.from.slice(0, 12);
  const menu = (): MenuItem[] => [
    ...more.map((a) => ({ label: a.label, run: () => void act(of, a, document.body) })),
    ...(more.length ? [{ separator: true as const }] : []),
    ...from.map((f) => ({ label: `Open “${nameInLine(f.title)}”${f.words ? ` at “${f.words.length > 48 ? `${f.words.slice(0, 48).replace(/\s+\S*$/, '')} and on` : f.words}”` : ''}`, icon: 'file' as const, run: () => void (f.line === undefined ? A.openPath(f.path) : A.openAtLine(f.path, f.line, 'current')) })),
    { separator: true },
    ...(no ? [] : [{ label: 'Not this', icon: 'close' as const, run: () => notThis(of) }]),
    { label: 'None like this', icon: 'close', run: () => notThisKind(of) },
  ];
  const at = from[0];
  return (
    <Row
      name={of.words}
      say={of.say}
      late={of.late}
      always
      onOpen={at ? (e) => (at.line === undefined ? A.openPath(at.path, { where: A.whereOf(e) }) : A.openAtLine(at.path, at.line, A.whereOf(e))) : undefined}
      acts={(first || no) && <>{no && <Btn kind="quiet" onClick={() => notThis(of)}>{no.label}</Btn>}{first && <Btn onClick={(e) => void act(of, first, e.currentTarget)}>{first.label}</Btn>}</>}
      menu={menu}
    />
  );
}

/** Those about one project, person or meeting, on its own page. Draws nothing when there is nothing. */
export function NoticedPart({ on, about, canEdit, most = 3 }: { on: On; about: string; canEdit: boolean; most?: number }) {
  const of = useShown(useNoticed(on, about));
  const [every, setEvery] = useState(false);
  if (!of.length) return null;
  const over = of.length > most + 1;
  return (
    <Part name="Noticed" count={of.length} acts={over && <Btn kind="quiet" aria-expanded={every} onClick={() => setEvery(!every)}>{every ? 'Fewer' : `All ${of.length}`}</Btn>}>
      <Rows name="Noticed">{(over && !every ? of.slice(0, most) : of).map((n) => <NoticedRow key={n.key} of={on === 'project' && n.here ? { ...n, ...n.here } : n} canEdit={canEdit} />)}</Rows>
    </Part>
  );
}
