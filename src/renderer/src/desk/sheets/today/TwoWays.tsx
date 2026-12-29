// Two answers to one fact, on Today: both with where and when they were said. Say which it is and the other is put right.

import type { MenuItem } from '../../../components/Menu';
import { aboutWords, asSaid, bothRight, isRight, useTwoAnswers, whereSaid } from '../../../parts/said/facts';
import { openBeside } from '../../../parts/meets/beside';
import * as A from '../../../state/actions';
import { Btn, Part, Row, Rows } from '../../kit/parts';
import type { TwoAnswers } from '../../../../../shared/two-answers';

const MOST = 4;
export function TwoWays({ canEdit }: { canEdit: boolean }) {
  const all = useTwoAnswers();
  if (!all.length) return null;
  const menu = (t: TwoAnswers): MenuItem[] => [
    ...[...t.a, ...t.b].slice(0, 6).map((s): MenuItem => ({ label: `Open “${s.title}”`, icon: 'forward', run: () => A.openAtLine(s.path, s.line) })),
    { separator: true },
    { label: 'See both side by side', icon: 'splitRight', run: () => openBeside(t.a[0].path, t.b[0].path) },
    { label: 'Both are right', icon: 'check', run: () => bothRight(t) },
  ];
  return (
    <Part name="Said two ways" count={all.length}>
      <Rows name="Said two ways" className="t-said">
        {all.slice(0, MOST).map((t) => (
          <Row
            key={t.key}
            name={`${aboutWords(t)}: ${t.a[0].said} or ${t.b[0].said}?`}
            say={`${whereSaid(t.a[0])} says ${asSaid(t, t.a[0])}. ${whereSaid(t.b[0])} says ${asSaid(t, t.b[0])}.`}
            title="Open the one said last"
            onOpen={(e) => A.openAtLine(t.a[0].path, t.a[0].line, A.whereOf(e))}
            always
            acts={[
              <Btn key="a" disabled={!canEdit} onClick={() => void isRight(t, 'a')}>{t.a[0].said} is right</Btn>,
              <Btn key="b" disabled={!canEdit} onClick={() => void isRight(t, 'b')}>{t.b[0].said} is right</Btn>,
            ]}
            menu={() => menu(t)}
          />
        ))}
      </Rows>
    </Part>
  );
}
