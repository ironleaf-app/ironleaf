// Another program went through a lot of your notes: said once, until it is looked at or put away.

import { visitSaid, worthSaying } from '../../../../../shared/visits';
import { noticeWhen } from '../../../lib/noticeWhen';
import * as A from '../../../state/actions';
import { Btn, Row, Rows } from '../../kit/parts';
import { idOf, saw, useLastSeen, useVisits } from '../places/Visit';

export function FromOutside() {
  const visits = useVisits();
  const seen = useLastSeen();
  const v = visits?.find((x) => x.to > seen && worthSaying(x));
  if (!v) return null;
  return (
    <Rows name="Changed outside Ironleaf" className="pp-outside">
      <Row name={visitSaid(v)} say="See which ones, and anything they lost." aside={noticeWhen(v.at)} onOpen={(e) => A.openChanges(idOf(v), A.whereOf(e))} always acts={<Btn kind="quiet" onClick={() => saw(v)}>Put away</Btn>} />
    </Rows>
  );
}
