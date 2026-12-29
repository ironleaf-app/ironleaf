// What is for somebody and won't make its day, on Today: the day it is due, the day it would really be done, and the message
// that says so drafted.

import type { MenuItem } from '../../../components/Menu';
import { dueDayWords, midDay } from '../../../../../shared/hub';
import { firstName } from '../../../../../shared/letters';
import * as A from '../../../state/actions';
import { runCommand } from '../../../state/commands';
import { Btn, Part, Row, Rows } from '../../kit/parts';
import type { AheadView } from '../../work/ahead';
import { useEarly } from '../../work/early';
import type { JobsApi } from '../../work/jobs';

const MOST = 3;
export function SoonLate({ api, a }: { api: JobsApi; a: AheadView | null }) {
  const { of, write, slip } = useEarly(api, a);
  if (!a || !of.length) return slip;
  const day = (iso: string) => midDay(dueDayWords(iso, a.today));
  return (
    <Part name="Going to be late" count={of.length}>
      <Rows name="Going to be late">
        {of.slice(0, MOST).map((e) => (
          <Row
            key={e.j.t.key}
            name={e.j.info.title || e.j.t.words}
            facts={<><span>Due {day(e.due)}</span><span>{e.lands ? `Done ${day(e.lands)} at this pace` : 'No room for it in these six weeks'}</span></>}
            always
            acts={[<Btn key="write" onClick={() => write(e)}>Tell {firstName(e.who)}</Btn>]}
            onOpen={(ev) => A.openAtLine(e.j.t.path, e.j.t.line, A.whereOf(ev))}
            menu={(): MenuItem[] => [
              ...(e.lands ? [{ label: `Make it ${day(e.lands)}`, icon: 'calendar' as const, disabled: !api.canEdit, run: () => api.setDue([e.j.t], e.lands) }] : []),
              { label: 'Do it tomorrow', icon: 'sun', disabled: !api.canEdit, run: () => void api.change([e.j.t], () => ({ planned: a.laid.days.slice(1).find((d) => d.min > 0)?.iso ?? null }), () => 'Planned for the next day with room.') },
              { label: 'Open Ahead', icon: 'forward', run: () => void runCommand('ahead') },
            ]}
          />
        ))}
      </Rows>
      {slip}
    </Part>
  );
}
