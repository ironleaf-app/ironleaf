// What other notes say about the one that is open: above it, what there is to raise with whoever it is
// with, and a fact it says one way and another note says another; under
// it, what was settled before about the paragraph being written.

import type { NotePart, NotePlace } from '../types';
import { useStill } from '../../desk/kit/still';
import { Btn, Tool } from '../../desk/kit/parts';
import { openMenu } from '../../components/Menu';
import * as A from '../../state/actions';
import { useAgainst } from '../meets/against';
import { openBeside } from '../meets/beside';
import { DecidedBelow } from './Decided';
import { TalkAbove } from './Talk';
import { aboutWords, asSaid, bothRight, isRight, useTwoAnswers, whereSaid } from './facts';

function TwoAbove(at: NotePlace) {
  const all = useTwoAnswers();
  const mine = useStill(at.isPrivate ? undefined : all.find((t) => [...t.a, ...t.b].some((s) => s.path === at.path)));
  // The line that is written against something settled says so under the page, with the same two figures.
  const said = useAgainst(at.path).some((a) => mine && [...mine.a, ...mine.b].some((x) => x.path === a.decision.path && x.line === a.decision.line));
  // Put right a moment ago, here or on Today.
  if (!mine || said || !all.includes(mine)) return null;
  const here = mine.a.some((s) => s.path === at.path) ? 'a' : 'b';
  const there = here === 'a' ? 'b' : 'a';
  const [me, other] = [mine[here].find((s) => s.path === at.path)!, mine[there][0]];
  const about = mine.kind === 'count' && asSaid(mine, me) !== me.said ? '' : `${aboutWords(mine)}: `;
  return (
    <div className="n-bar x-said" role="status">
      <p>
        {about}{about ? 'this' : 'This'} note says <button type="button" className="x-said-go" title="Go to where it says so" onClick={() => at.jump(me.line)}>{asSaid(mine, me)}</button>, and {whereSaid(other)} says{' '}
        <button type="button" className="x-said-go" title={`Open “${other.title}” where it says so`} onClick={(e) => A.openAtLine(other.path, other.line, A.whereOf(e))}>{asSaid(mine, other)}</button>.
      </p>
      {at.canEdit && (
        <>
          <Btn onClick={() => void isRight(mine, here)}>{me.said} is right</Btn>
          <Btn onClick={() => void isRight(mine, there)}>{other.said} is right</Btn>
          <Tool icon="more" name="More about these two" onClick={(e) => openMenu(e.currentTarget, [{ label: 'See both side by side', icon: 'splitRight', run: () => openBeside(me.path, other.path) }, { label: 'Both are right', icon: 'check', run: () => bothRight(mine) }])} />
        </>
      )}
    </div>
  );
}

/** What there is to raise first, then what is said two ways. */
const Says = (at: NotePlace) => <><TalkAbove {...at} /><TwoAbove {...at} /></>;
export const saidNote: NotePart = { Says, Below: DecidedBelow };
