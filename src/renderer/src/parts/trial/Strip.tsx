// Over a sheet that was picked up: what was next, and what has changed since. It stays until it is done with.

import type { Picked } from './downs';
import { usePicked } from './downs';
import { forget } from './putDown';
import { Btn } from '../../desk/kit/parts';
import { showError } from '../../state/store';
import { allNews, News, sinceWords } from './News';

function Strip({ of }: { of: Picked }) {
  const { down, since } = of;
  const none = allNews(since).length === 0;
  return (
    <aside className="x-trial-strip" aria-label="What you were about to do">
      <div>
        <p>{down.line ? <>You were about to: <b>{down.line}</b></> : <>You put <b>{down.name}</b> down without saying what was next.</>}</p>
        <div className="x-trial-strip-since"><span>{none ? `Nothing has changed since ${sinceWords(down.at)}.` : `Since ${sinceWords(down.at)}:`}</span>{!none && <News since={since} most={3} where="current" />}</div>
      </div>
      <Btn onClick={() => void forget(down, `Done with ‘${down.name}’.`).catch(showError)}>Done with this</Btn>
    </aside>
  );
}

export function PickedUp({ tab }: { tab: string }) {
  const picked = usePicked();
  return picked?.tab === tab ? <Strip of={picked} /> : null;
}
