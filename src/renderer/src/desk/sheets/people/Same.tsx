// Two names that look like one person: put together, or said to be two.

import { mergePreviewWords } from '../../../../../shared/people';
import * as A from '../../../state/actions';
import { lifeChanged, mergePair } from '../../../state/life';
import { openPersonPage } from '../../../state/openRef';
import { showError } from '../../../state/store';
import { Btn, Part, Row, Rows } from '../../kit/parts';
import type { People } from './data';

export function Same({ data }: { data: People }) {
  if (!data.same.length) return null;
  const apart = (keep: string, other: string) => void window.nv.life.people.notSame(keep, other).then(() => lifeChanged(), showError);
  return (
    <Part name="One person, or two?">
      <Rows name="One person, or two?">
        {data.same.slice(0, 3).map((p) => (
          <Row
            key={`${p.keep}:${p.other}`}
            name={`${p.keepName} and ${p.otherName}`}
            say={<span className="d-pencil">{p.why}{/[.!?]$/.test(p.why) ? '' : '.'}{p.preview ? ` ${mergePreviewWords(p.preview)}` : ''}</span>}
            onOpen={(e) => openPersonPage(p.keep, A.whereOf(e))}
            acts={<><Btn kind="quiet" onClick={() => apart(p.keep, p.other)}>Two people</Btn><Btn kind="quiet" onClick={() => void mergePair(p.keep, p.other)}>Put them together</Btn></>}
            always
          />
        ))}
      </Rows>
    </Part>
  );
}
