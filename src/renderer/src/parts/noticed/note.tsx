// What was noticed about the note that is open, above it.

import { nameInLine } from '../../../../shared/notes-list';
import { openMenu } from '../../components/Menu';
import { Btn, Tool } from '../../desk/kit/parts';
import * as A from '../../state/actions';
import type { NoticedBy } from '../../../../shared/noticed';
import type { NotePart, NotePlace } from '../types';
import { act, notThis, notThisKind, useNoticed, useShown } from './noticed';

const ON = ['note', 'meeting'] as const;

function One({ of: n, at }: { of: NoticedBy; at: NotePlace }) {
  const no = n.acts.find((a) => a.is === 'not');
  const [first, ...more] = n.acts.filter((a) => a !== no && (at.canEdit || (a.is !== 'put' && a.is !== 'task' && a.is !== 'slip' && a.is !== 'checked' && a.is !== 'like' && a.is !== 'catch')));
  const from = n.from.filter((f) => f.path !== at.path).slice(0, 8);
  return (
    <div className="n-bar x-said" role="status">
      <p>{n.words}{n.say && !/[.?]$/.test(n.words) && '.'}{n.say ? <> <span className="nq-say">{n.say}</span></> : null}</p>
      {first && <Btn onClick={(e) => void act(n, first, e.currentTarget)}>{first.label}</Btn>}
      {no && <Btn kind="quiet" onClick={() => notThis(n)}>{no.label}</Btn>}
      <Tool icon="more" name="More about this" onClick={(e) => {
        const anchor = e.currentTarget;
        openMenu(anchor, [
          ...more.map((a) => ({ label: a.label, run: () => void act(n, a, anchor) })),
          ...from.map((f) => ({ label: `Open “${nameInLine(f.title)}”`, icon: 'file' as const, run: () => void (f.line === undefined ? A.openPath(f.path) : A.openAtLine(f.path, f.line, 'current')) })),
          ...(no ? [] : [{ label: 'Not this', icon: 'close' as const, run: () => notThis(n) }]),
          { label: 'None like this', icon: 'close' as const, run: () => notThisKind(n) },
        ]);
      }} />
    </div>
  );
}
const Says = (at: NotePlace) => useShown(useNoticed(ON, at.isPrivate ? null : at.path)).map((n) => <One key={n.key} of={n} at={at} />);
export const noticedNote: NotePart = { Says };
