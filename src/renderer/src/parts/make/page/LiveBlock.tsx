// A block alive on a page, not in a note: its lines are held here and written nowhere.

import { useEffect, useRef } from 'react';
import { blockLines, changeLines, type BlockCode } from '../../../../../shared/block-note';
import { Sealed } from '../sealed';

export function LiveBlock({ name, code, source, ready, onSource, onWrong, onStarted }: { name: string; code: BlockCode; source: string; ready: boolean; onSource?(next: string): void; onWrong?(words: string, line: number): void; onStarted?(): void }) {
  const at = useRef<HTMLDivElement>(null);
  const sealed = useRef<Sealed>(null);
  const now = useRef({ source, onSource, onWrong, onStarted });
  const { html, css, js } = code;
  const ran = useRef(code);
  Object.assign(now.current, { onSource, onWrong, onStarted });

  useEffect(() => {
    const s = new Sealed({
      name,
      code: ran.current,
      lines: blockLines(now.current.source),
      canEdit: true,
      ready,
      change: (c) => {
        now.current.source = changeLines(now.current.source, c);
        s.lines(blockLines(now.current.source));
        now.current.onSource?.(now.current.source);
      },
      wrong: (words, line) => now.current.onWrong?.(words, line),
      started: () => now.current.onStarted?.(),
    });
    sealed.current = s;
    at.current!.append(s.dom);
    return () => (s.gone(), s.dom.remove());
  }, [name, ready]);
  useEffect(() => {
    if (ran.current.html === html && ran.current.css === css && ran.current.js === js) return;
    ran.current = { html, css, js };
    sealed.current?.code(ran.current);
  }, [html, css, js]);
  useEffect(() => {
    if (source === now.current.source) return;
    now.current.source = source;
    sealed.current?.lines(blockLines(source));
  }, [source]);
  return <div ref={at} className="x-make-live" />;
}
