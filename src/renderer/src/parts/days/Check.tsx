// A checked note says so by its tools, and asks again in a quiet strip when its day comes.

import { useEffect, useMemo, useState } from 'react';
import { checkedOf, sameAgain, sayChecked } from '../../../../shared/checked';
import { sayDay } from '../../../../shared/day-count';
import { readProps } from '../../../../shared/frontmatter';
import { nameInLine } from '../../../../shared/notes-list';
import { Icon } from '../../components/Icon';
import { openMenu } from '../../components/Menu';
import { Btn } from '../../desk/kit/parts';
import { useApp } from '../../state/store';
import type { NotePlace } from '../types';
import { checkAgain, lengths, myName, outOfDate } from './checking';
import { knownOf, onKnown, today } from './known';

/** Only a note with the mark is read for it: most have none. */
const marked = (text: string) => /^---\r?\n[\s\S]{0,8000}?^(?:checked|out of date):/m.test(text);

function useCheck(at: NotePlace) {
  const has = marked(at.text);
  const check = useMemo(() => (has ? checkedOf(readProps(at.text)) : null), [has, at.text]);
  // Asked again each time it is saved.
  const saved = useApp((s) => s.byPath.get(at.path)?.mtime);
  const [, again] = useState(0);
  const [me, setMe] = useState<string | null>(null);
  useEffect(() => {
    if (!has) return;
    void myName().then(setMe);
    return onKnown(() => again((n) => n + 1));
  }, [has, saved]);
  return { check, me, changed: !!check && !at.isPrivate && knownOf(at.path).changed };
}

export function CheckedHead(at: NotePlace) {
  const { check: c, me, changed } = useCheck(at);
  if (!c) return null;
  const due = !c.wrong && !!c.again && c.again <= today();
  const words = `${sayChecked(c, today(), me)}${changed ? ', and changed since' : ''}`;
  // Beside the note's tools there is room for the day; the rest is said on resting there, and in the strip when it is due.
  const short = c.wrong ? 'Out of date' : `Checked ${nameInLine(c.on)}${changed ? ', changed since' : ''}`;
  return (
    <button type="button" className="x-days-check" data-tone={c.wrong ? 'late' : due || changed ? 'due' : undefined} title={words} aria-label={words} disabled={!at.canEdit} aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, lengths(at.path))}>
      <Icon name={c.wrong ? 'flag' : 'check'} size={14} />
      <span>{short}</span>
    </button>
  );
}

export function CheckedAbove(at: NotePlace) {
  const { check: c, me } = useCheck(at);
  if (!c) return null;
  const day = today();
  if (c.wrong)
    return (
      <div className="n-bar" role="status">
        <p>This note is out of date. {c.by && c.by !== me ? `${c.by} checked it on ${sayDay(c.on, day)}` : 'It was marked so'}{c.by && c.by !== me ? '.' : ` on ${sayDay(c.wrong, day)}.`}</p>
        {at.canEdit && <Btn onClick={(e) => openMenu(e.currentTarget, lengths(at.path))}>It’s right now</Btn>}
      </div>
    );
  if (!c.again || c.again > day) return null;
  return (
    <div className="n-bar x-days-due" role="status">
      <p>This was good until {c.again === day ? 'today' : sayDay(c.again, day)}. Is it still right?</p>
      {at.canEdit && (
        <>
          <Btn kind="quiet" onClick={() => void outOfDate(at.path)}>It’s out of date</Btn>
          <Btn kind="quiet" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, lengths(at.path))}>Change when</Btn>
          <Btn kind="main" title={sameAgain(c, day) === 'always' ? undefined : 'For as long again'} onClick={() => void checkAgain(at.path)}>Still right</Btn>
        </>
      )}
    </div>
  );
}
