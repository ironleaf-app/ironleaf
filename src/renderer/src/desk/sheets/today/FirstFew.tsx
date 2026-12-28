// A list whose lines come from many places and draw themselves, or nothing: the first ten of what there is, and the rest
// at a press. Nothing is left out without saying so.

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Btn, Rows } from '../../kit/parts';

const MOST = 10;

export function FirstFew({ name, children }: { name: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [n, setN] = useState(0);
  const [all, setAll] = useState(false);
  useLayoutEffect(() => {
    const ul = box.current?.querySelector('ul');
    if (!ul) return;
    const count = () => setN(ul.children.length);
    count();
    const seen = new MutationObserver(count);
    seen.observe(ul, { childList: true });
    return () => seen.disconnect();
  }, []);
  // One or two over is no reason for a press.
  const over = n > MOST + 2;
  return (
    <div ref={box} className="td-few" data-few={(over && !all) || undefined}>
      <Rows name={name}>{children}</Rows>
      {over && <Btn kind="quiet" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Fewer' : `${n - MOST} more`}</Btn>}
    </div>
  );
}
