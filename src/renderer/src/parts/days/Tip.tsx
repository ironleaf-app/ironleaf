// Resting on a word that leans, or putting the caret in it, says which day it meant and what can be done about it.

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { saySpan } from '../../../../shared/day-count';
import { sayMeant, type LeaningWord } from '../../../../shared/written-on';
import { Btn } from '../../desk/kit/parts';
import { minPopupTop } from '../../lib/windowButtons';
import { showError } from '../../state/store';
import type { NotePlace } from '../types';
import { makeOf, pageOf, writeDay } from './act';
import { idOf, onKnown, today, wordsIn } from './known';
import { markPage, unmarkPage } from './readMarks';

const WIDE = 416;
const SOON = 260;
const CARET = 420;

const wordAt = (n: EventTarget | Node | null): HTMLElement | null => (n instanceof Element ? n : n instanceof Node ? n.parentElement : null)?.closest<HTMLElement>('.x-days-word') ?? null;

/** The dotted line on a page that is read, put back whenever the page is drawn again. */
function useReadMarks(at: NotePlace, words: readonly LeaningWord[]): void {
  useEffect(() => {
    const box = at.within.current;
    if (at.mode !== 'reading' || !box) return;
    let frame = 0;
    const mark = () => {
      frame = 0;
      const page = box.querySelector<HTMLElement>('.reading-body, .paper-pages');
      seen.disconnect();
      if (page) markPage(page, words, at.text);
      seen.observe(box, { childList: true, subtree: true });
    };
    const seen = new MutationObserver(() => (frame ||= requestAnimationFrame(mark)));
    mark();
    return () => {
      cancelAnimationFrame(frame);
      seen.disconnect();
      const page = box.querySelector<HTMLElement>('.reading-body, .paper-pages');
      if (page) unmarkPage(page);
    };
  }, [at.within, at.mode, at.text, words]);
}

const NO_WORDS: readonly LeaningWord[] = [];

export default function Tip(at: NotePlace) {
  const [words, setWords] = useState(NO_WORDS);
  const [open, setOpen] = useState<{ id: string; rect: DOMRect } | null>(null);
  const timer = useRef(0);
  const tip = useRef<HTMLElement>(null);
  /** Put away with Escape: not shown again until the caret has been somewhere else. */
  const away = useRef('');

  useEffect(() => {
    let live = true;
    const look = () => void wordsIn(at.path, at.text).then((next) => live && setWords(next.length ? next : NO_WORDS));
    look();
    const stop = onKnown(look);
    return () => {
      live = false;
      stop();
    };
  }, [at.path, at.text]);
  useReadMarks(at, words);

  const after = useCallback((ms: number, run: () => void) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(run, ms);
  }, []);
  const show = useCallback((el: HTMLElement) => el.isConnected && setOpen({ id: el.dataset.day ?? '', rect: el.getClientRects()[0] ?? el.getBoundingClientRect() }), []);

  const any = words.length > 0;
  useEffect(() => {
    const box = at.within.current;
    if (!box || !any) return;
    const over = (e: Event) => {
      const el = wordAt(e.target);
      if (el) after(SOON, () => show(el));
    };
    const out = (e: Event) => wordAt(e.target) && after(SOON, () => setOpen(null));
    const caret = () => {
      const s = document.getSelection();
      const typing = document.activeElement?.closest('.cm-content');
      if (!s || !typing || !box.contains(typing)) return;
      const el = s.isCollapsed ? wordAt(s.anchorNode) : null;
      if (!el) {
        away.current = '';
        after(SOON, () => setOpen(null));
      } else if (el.dataset.day !== away.current) after(CARET, () => show(el));
    };
    const focus = (e: FocusEvent) => {
      const el = wordAt(e.target);
      if (el) after(0, () => show(el));
    };
    box.addEventListener('pointerover', over);
    box.addEventListener('pointerout', out);
    box.addEventListener('focusin', focus);
    box.addEventListener('focusout', out);
    document.addEventListener('selectionchange', caret);
    return () => {
      window.clearTimeout(timer.current);
      box.removeEventListener('pointerover', over);
      box.removeEventListener('pointerout', out);
      box.removeEventListener('focusin', focus);
      box.removeEventListener('focusout', out);
      document.removeEventListener('selectionchange', caret);
    };
  }, [at.within, any, after, show]);

  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      const press = e.key === 'Enter' && wordAt(document.activeElement) && tip.current?.querySelector('button');
      if (press) {
        e.preventDefault();
        press.focus();
        return window.clearTimeout(timer.current);
      }
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      away.current = open.id;
      setOpen(null);
    };
    const shut = () => setOpen(null);
    window.addEventListener('keydown', key, true);
    window.addEventListener('scroll', shut, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('scroll', shut, true);
    };
  }, [open]);

  const w = open && words.find((x) => idOf(x) === open.id);
  if (!open || !w) return null;
  const { rect } = open;
  const { means } = w;
  const under = rect.bottom + 170 < window.innerHeight;
  const act = (run: (page: NonNullable<ReturnType<typeof pageOf>>) => Promise<void>) => () => {
    const page = pageOf(at.path, at.tabId, at.change);
    setOpen(null);
    if (page) void run(page).catch(showError);
  };
  const ahead = means.to >= today() && !means.or;
  return createPortal(
    <aside
      ref={tip}
      className="x-days-tip"
      role="dialog"
      aria-label={`What “${w.words}” meant`}
      style={{ width: WIDE, left: Math.max(8, Math.min(rect.left - 12, window.innerWidth - WIDE - 8)), ...(under ? { top: Math.max(minPopupTop(), rect.bottom + 6) } : { bottom: window.innerHeight - rect.top + 6 }) }}
      onMouseMove={() => window.clearTimeout(timer.current)}
      onMouseLeave={() => after(SOON, () => setOpen(null))}
      onFocus={() => window.clearTimeout(timer.current)}
      onBlur={() => after(SOON, () => setOpen(null))}
      // The caret stays where it was while a button here is pressed.
      onMouseDown={(e) => e.preventDefault()}
    >
      <p>{sayMeant(w, today())}</p>
      {at.canEdit && (
        <div>
          {means.or ? (
            <>
              <Btn onClick={act((p) => writeDay(p, w))}>Write in {saySpan(means, today())}</Btn>
              <Btn kind="quiet" onClick={act((p) => writeDay(p, w, true))}>{saySpan(means.or, today())} instead</Btn>
            </>
          ) : (
            <Btn title="Ctrl+." onClick={act((p) => writeDay(p, w))}>Write the day in</Btn>
          )}
          {ahead && <Btn kind="quiet" onClick={act((p) => makeOf(p, w, 'task'))}>Make it a task</Btn>}
          {ahead && <Btn kind="quiet" onClick={act((p) => makeOf(p, w, 'reminder'))}>Remind me</Btn>}
        </div>
      )}
    </aside>,
    document.body,
  );
}
