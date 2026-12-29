// A note as slides, one sheet at a time over everything: split where it has a line across it, else at its headings.

import { useEffect, useMemo, useRef, useState } from 'react';
import { Btn, None, Slip, Tool, Wait } from '../desk/kit/parts';
import { hydrate } from '../lib/hydrate';
import { renderMarkdown } from '../lib/markdownRender';
import { frontOf } from '../../../shared/page-back';
import { docs } from '../state/docs';

export function Slides({ path, onClose }: { path: string; onClose(): void }) {
  const [slides, setSlides] = useState<string[] | null>(null);
  const [at, setAt] = useState(0);
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      const text = frontOf(docs.text(path) ?? (await window.nv.notes.read(path).catch(() => ''))).replace(/^---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*\r?\n/, '');
      const ruled = text.split(/\r?\n-{3,}\s*\r?\n/);
      if (live) setSlides((ruled.length > 1 ? ruled : text.split(/\r?\n(?=#{1,2}\s)/)).map((p) => p.trim()).filter(Boolean));
    })();
    return () => void (live = false);
  }, [path]);
  const html = useMemo(() => renderMarkdown(slides?.[at] ?? '', { from: path }), [slides, at, path]);
  useEffect(() => {
    if (page.current) void hydrate(page.current, 1);
  }, [html]);
  const last = (slides?.length ?? 1) - 1;
  const go = (to: number) => setAt(Math.max(0, Math.min(last, to)));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!slides?.length || (/^( |Enter)$/.test(e.key) && (e.target as Element).closest?.('button'))) return;
      const el = page.current;
      const by = ['ArrowDown', 'PageDown', ' '].includes(e.key) ? 1 : ['ArrowUp', 'PageUp'].includes(e.key) ? -1 : 0;
      // One too long for the window is read to its end before the next.
      if (el && by && (by > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 2 : el.scrollTop > 0)) el.scrollBy({ top: by * el.clientHeight * 0.8 });
      else if (by > 0 || ['ArrowRight', 'Enter'].includes(e.key)) go(at + 1);
      else if (by < 0 || ['ArrowLeft', 'Backspace'].includes(e.key)) go(at - 1);
      else if (e.key === 'Home') go(0);
      else if (e.key === 'End') go(last);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });
  return (
    <Slip className="sl-show" name="Slides" onClose={onClose}>
      <div className="sl-show-in">
        {!slides ? <Wait name="Getting the slides" /> : !slides.length ? (
          <None title="Nothing to show yet." act={<Btn kind="main" autoFocus onClick={onClose}>Back to the note</Btn>}>Put a line of three dashes between slides, or start each with a heading.</None>
        ) : (
          <>
            {/* Raw HTML in a note is never rendered (lib/markdownRender.ts). */}
            <div key={at} ref={page} className="markdown d-scroll" onClick={(e) => go(at + (e.clientX > window.innerWidth / 3 ? 1 : -1))} dangerouslySetInnerHTML={{ __html: html }} />
            <footer>
              <Tool icon="back" name="The slide before" disabled={!at} onClick={() => go(at - 1)} />
              <span>{at + 1} of {slides.length}</span>
              <Tool icon="forward" name="The next slide" disabled={at === last} onClick={() => go(at + 1)} />
              <Btn kind="quiet" title="Escape" onClick={onClose}>Finish</Btn>
            </footer>
          </>
        )}
      </div>
    </Slip>
  );
}
