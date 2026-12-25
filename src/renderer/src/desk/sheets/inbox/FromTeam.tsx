// What someone in a team asked of you, until it is opened.

import { peopleInSpace, useTeams } from '../../../components/teams/TeamEntry';
import * as A from '../../../state/actions';
import { readNotifications, useNotifications } from '../../../state/notifications';
import { Part, Row, Rows } from '../../kit/parts';

export function FromTeam() {
  useTeams();
  const items = useNotifications().items.filter((i) => (i.kind === 'team-task' || i.kind === 'team-mention') && i.note && peopleInSpace(i.note).some((p) => p.me));
  if (!items.length) return null;
  return (
    <Part name="From your team" count={items.length}>
      <Rows name="From your team">
        {items.map((i) => <Row key={i.id} name={i.title} say={i.body} aside={i.read ? undefined : 'New'} onOpen={() => (A.openAtLine(i.note!, i.line ?? 0), void readNotifications([i]))} />)}
      </Rows>
    </Part>
  );
}
