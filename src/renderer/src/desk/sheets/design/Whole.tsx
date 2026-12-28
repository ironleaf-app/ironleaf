// The pages alone, one at a time over the whole screen: slides for a room, or anything read closely. The arrows turn them.

import { useEffect, useRef, useState } from 'react';
import type { Made } from '../../../../../shared/press';
import { Tool } from '../../kit/parts';
import { Leaf } from './Drawn';

export function Whole({ made, first, onClose }: { made: Made; first: number; onClose(): void }) {
  const [at, setAt] = useState(Math.min(first, made.pages.length - 1));
  const [notes, setNotes] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const turn = (by: number) => setAt((i) => Math.max(0, Math.min(made.pages.length - 1, i + by)));
  useEffect(() => {
    const el = box.current!;
    el.showPopover();
    el.focus();
    void document.documentElement.requestFullscreen?.().catch(() => {});
    const left = () => void (!document.fullscreenElement && close.current());
    document.addEventListener('fullscreenchange', left);
    return () => {
      document.removeEventListener('fullscreenchange', left);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, []);
  const said = made.pages[at].notes;
  return (
    <div
      ref={box}
      className="dn-whole"
      popover="manual"
      role="dialog"
      aria-label={made.title}
      tabIndex={-1}
      style={{ background: made.skin.dark ? made.skin.paper : undefined }}
      onKeyDown={(e) => {
        const by = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, ' ': 1, Enter: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1, Backspace: -1, Home: -9999, End: 9999 }[e.key];
        if (e.key === 'Escape') onClose();
        else if (e.key.toLowerCase() === 'n') setNotes((v) => !v);
        else if (!by || ((e.key === ' ' || e.key === 'Enter') && (e.target as HTMLElement).closest('button'))) return;
        else turn(by);
        e.preventDefault();
        e.stopPropagation();
      }}
      onClick={(e) => !(e.target as HTMLElement).closest('button, .dn-notes') && turn(e.clientX < window.innerWidth / 3 ? -1 : 1)}
    >
      <Leaf made={made} at={at} />
      {notes && said && <p className="dn-notes d-scroll">{said}</p>}
      <p className="dn-turn">
        <Tool icon="back" name="The one before" disabled={at === 0} onClick={() => turn(-1)} />
        <span>{at + 1} of {made.pages.length}</span>
        <Tool icon="forward" name="The next one" disabled={at === made.pages.length - 1} onClick={() => turn(1)} />
        {said && <Tool icon="notes" name={notes ? 'Put the notes away' : 'Your notes for this one'} aria-pressed={notes} onClick={() => setNotes(!notes)} />}
        <Tool icon="close" name="Close" onClick={onClose} />
      </p>
    </div>
  );
}
