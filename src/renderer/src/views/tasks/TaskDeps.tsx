// A task's parts and what it waits on, on its row (3.1 wave B, #5; src/shared/task-deps.ts says what they are).
// "2/5" with a small ring when it has sub-tasks; "Waiting on …" with the chain when an open task it names comes first;
// "2 wait on this" when other tasks wait on it. Each name opens its task.

import { waitChain } from '../../../../shared/task-deps';
import * as A from '../../state/actions';
import { whereOf } from '../../lib/openRules';

export function PartsRing({ done, total, size = 18 }: { done: number; total: number; size?: number }) {
  const stroke = 3;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = total ? done / total : 0;
  return (
    <span className={`wb-parts${done === total ? ' is-all' : ''}`} role="img" aria-label={`${done} of ${total} parts done`} title={`${done} of ${total} parts done`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} className="wb-parts-track" strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} className="wb-parts-fill" strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${c * v} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <span className="wb-parts-n">
        {done}/{total}
      </span>
    </span>
  );
}

export function TaskDeps({ text, parts, holds, done }: { text: string; parts?: { done: number; total: number }; holds?: number; done: boolean }) {
  const chain = done ? [] : waitChain(text);
  if (!parts && !chain.length && !holds) return null;
  return (
    <span className="wb-deps" role="group" aria-label="Parts and waiting" onClick={(e) => e.stopPropagation()}>
      {parts && <PartsRing done={parts.done} total={parts.total} />}
      {chain.length > 0 && (
        <span className="wb-wait" title="It stays off Today until these are done">
          <span className="wb-wait-mark" aria-hidden="true" />
          <span>Waiting on</span>
          {chain.map((c, i) => (
            <span key={c.id} className="wb-wait-step">
              {i > 0 && <span className="wb-wait-arrow" aria-label="which waits on">←</span>}
              <button type="button" className="ln-link" title={`Open “${c.words}”`} onClick={(e) => A.openAtLine(c.path, c.line, whereOf(e))}>
                {c.words}
              </button>
            </span>
          ))}
        </span>
      )}
      {!!holds && !done && <span className="wb-holds">{holds === 1 ? '1 task waits on this' : `${holds} tasks wait on this`}</span>}
    </span>
  );
}
