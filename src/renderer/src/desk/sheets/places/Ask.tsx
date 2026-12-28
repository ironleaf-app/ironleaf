// A question on its own slip: what will happen, what it needs to know, and the button that does it, last. Enter does
// it, Escape leaves, and what goes wrong is said on the slip, where it can be put right. A person's own style snippets
// never reach a question (shared/css-snippets.ts).

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { errorMessage } from '../../../lib/errors';
import { Btn, Slip } from '../../kit/parts';
import { OnDesk } from './parts';

export function Ask({ title, say, children, ok, onGo, no, more, wide, danger, className, onClose }: {
  title: string;
  say?: ReactNode;
  children?: ReactNode;
  /** The button that does it. Without one the slip only tells, and the way out is the main button. */
  ok?: string;
  onGo?(): unknown;
  no?: string;
  /** Other ways on, at the left of the buttons. */
  more?: ReactNode;
  wide?: boolean;
  danger?: boolean;
  className?: string;
  onClose(): void;
}) {
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState('');
  const form = useRef<HTMLFormElement>(null);
  const main = useRef<HTMLSpanElement>(null);
  const ready = !ok || !!onGo;
  const opened = useRef(false);
  // The words to type come first; a slip with none is answered by Enter. Something still being read is waited for, and
  // the keys are left where the person has taken them.
  useEffect(() => {
    const now = document.activeElement;
    if (opened.current && now?.closest('form') === form.current && !now?.closest('.d-slip-acts')) return;
    opened.current = true;
    const at = form.current?.querySelector<HTMLElement>('[data-first]') ?? form.current?.querySelector<HTMLElement>(':is(input, textarea):not([type=checkbox], [type=radio], .pl-saved, :disabled), [type=radio]:checked');
    (at ?? main.current?.querySelector<HTMLElement>('button:not(:disabled)'))?.focus();
  }, [ready, title]);
  const go = async () => {
    if (busy) return;
    if (!ok) return onClose();
    if (!onGo) return;
    setBusy(true);
    setWrong('');
    try {
      await onGo();
    } catch (err) {
      setWrong(errorMessage(err));
    }
    setBusy(false);
  };
  const leave = () => !busy && onClose();
  return (
    <OnDesk>
      <Slip wide={wide} onClose={leave} name={title} className={`nv-protected ${className ?? ''}`}>
        <form ref={form} className="d-slip-in sl-ask" aria-busy={busy || undefined} onSubmit={(e) => (e.preventDefault(), void go())}>
          <h2>{title}</h2>
          {say && <div className="d-slip-say">{say}</div>}
          {children}
          {wrong && <p className="sl-wrong" role="alert">{wrong}</p>}
          <div className="d-slip-acts">
            {more && <span className="sl-more">{more}</span>}
            {ok && <Btn kind="quiet" disabled={busy} onClick={leave}>{no ?? 'Cancel'}</Btn>}
            <span ref={main}><Btn kind={danger ? 'danger-main' : 'main'} type="submit" disabled={busy || !ready}>{ok ?? no ?? 'Close'}</Btn></span>
          </div>
        </form>
      </Slip>
    </OnDesk>
  );
}
