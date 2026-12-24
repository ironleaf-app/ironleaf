// One slip of coloured paper: its words, ticked in place and written over where they lie. The sheet of stickies and the
// little window one can be popped out to both draw it from here.

import { useCallback, useEffect, useRef, useState } from 'react';
import { stickyPopoutPath } from '../../../../../shared/popout';
import { STICKY_COLORS, type StickyColor, type StickyNote } from '../../../../../shared/stickies';
import { isEnterKey } from '../../../lib/enterKey';
import { showError, useApp } from '../../../state/store';
import { Btn, Tick, Tool, Wait } from '../../kit/parts';
import { inOrder, linesOf, nextLine, tickLine } from './words';

export const PAPER: Record<StickyColor, string> = { amber: 'Yellow', leaf: 'Green', blue: 'Blue', rose: 'Pink', slate: 'Grey' };

/** Every sticky as kept on disk, with the words being typed now kept a moment after the last key, and on the way out. */
export function useStickies() {
  const revision = useApp((s) => s.filesRevision);
  const [list, setList] = useState<StickyNote[] | null>(null);
  const late = useRef(new Map<string, { text: string; timer: ReturnType<typeof setTimeout> }>());
  useEffect(() => {
    let alive = true;
    window.nv.stickies.list().then((all) => alive && setList(inOrder(all).map((s) => ({ ...s, text: late.current.get(s.path)?.text ?? s.text }))), showError);
    return () => void (alive = false);
  }, [revision]);

  const put = useCallback((path: string, patch: { text?: string; color?: StickyColor }) => setList((all) => all?.map((s) => (s.path === path ? { ...s, ...patch } : s)) ?? null), []);
  const flush = useCallback(() => {
    for (const [path, { text, timer }] of late.current) {
      clearTimeout(timer);
      void window.nv.stickies.save(path, { text }).catch(showError);
    }
    late.current.clear();
  }, []);
  useEffect(() => {
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [flush]);
  const write = (path: string, text: string) => {
    put(path, { text });
    clearTimeout(late.current.get(path)?.timer);
    late.current.set(path, { text, timer: setTimeout(flush, 400) });
  };
  const paint = (path: string, color: StickyColor) => {
    put(path, { color });
    void window.nv.stickies.save(path, { color }).catch(showError);
  };
  /** Takes away one that never had words. */
  const drop = (path: string) => {
    clearTimeout(late.current.get(path)?.timer);
    late.current.delete(path);
    setList((all) => all?.filter((s) => s.path !== path) ?? null);
    return window.nv.stickies.delete(path).catch(showError);
  };
  return { list, setList, write, paint, flush, drop };
}

export function Words({ text, writing, onText, onWriting, name = 'What it says' }: { text: string; writing: boolean; onText(next: string): void; onWriting(on: boolean): void; name?: string }) {
  const canEdit = useApp((s) => s.canEdit);
  if (writing)
    return <textarea className="cv-sticky-in" autoFocus defaultValue={text} aria-label={name} placeholder="Write something down" onFocus={(e) => e.target.setSelectionRange(text.length, text.length)} onChange={(e) => onText(e.target.value)} onBlur={() => onWriting(false)} onKeyDown={(e) => {
      if (e.key === 'Escape' || (isEnterKey(e) && (e.ctrlKey || e.metaKey))) onWriting(false);
      else {
        const el = e.currentTarget;
        const next = isEnterKey(e) && !e.shiftKey && el.selectionStart === el.selectionEnd ? nextLine(el.value, el.selectionStart) : null;
        e.stopPropagation();
        if (!next) return;
        el.value = next.text;
        el.setSelectionRange(next.at, next.at);
        onText(next.text);
      }
      e.preventDefault();
      e.stopPropagation();
    }} />;
  const lines = linesOf(text);
  const head = lines.length > 1 && lines[0].kind === 'text' ? 0 : -1;
  return (
    <div className="cv-sticky-in" onClick={(e) => canEdit && !(e.target as Element).closest('button') && !getSelection()?.toString() && onWriting(true)}>
      {lines.map((l) => (l.kind === 'task' ? <p key={l.index} data-done={l.checked || undefined}><Tick on={!!l.checked} name={l.text || 'This line'} disabled={!canEdit} onChange={() => onText(tickLine(text, l.index))} /><span>{l.text}</span></p> : <p key={l.index}>{l.index === head ? <b>{l.text.replace(/^#+\s*/, '')}</b> : l.text || '\u00a0'}</p>))}
    </div>
  );
}

export const Papers = ({ value, onPick }: { value?: StickyColor; onPick(c: StickyColor): void }) => (
  <span className="cv-colours" role="group" aria-label="Paper" data-of="paper">{STICKY_COLORS.map((c) => <button key={c} type="button" data-paper={c} title={PAPER[c]} aria-label={PAPER[c]} aria-pressed={value === c} onClick={() => onPick(c)} />)}</span>
);

/** One on its own, filling a small window that can stay over the others. */
export function Alone({ path, id, top: asked }: { path?: string; id?: string; top?: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const { list, write, paint } = useStickies();
  const [writing, setWriting] = useState(false);
  const [top, setTop] = useState(asked !== false);
  const at = path ?? stickyPopoutPath(id!);
  const s = list?.find((x) => x.path.toLowerCase() === at.toLowerCase());
  const name = s ? linesOf(s.text).find((l) => l.text.trim())?.text.replace(/^#+\s*/, '') || 'A sticky' : undefined;
  const own = id && s ? { slug: s.slug, color: s.color } : null;
  useEffect(() => {
    if (!name) return;
    document.title = name;
    if (own) void window.nv.popout.report({ kind: 'sticky', id: own.slug, color: own.color, alwaysOnTop: top }, name).catch(() => {});
  }, [name, own?.slug, own?.color, top]); // eslint-disable-line react-hooks/exhaustive-deps
  // The window is the slip: it has the keys whenever nothing in it does, and Enter writes.
  const room = useRef<HTMLElement>(null);
  useEffect(() => void (s && !writing && document.activeElement === document.body && room.current?.focus({ preventScroll: true })), [!s, writing]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!s) return <main className="cv cv-alone">{list ? <p className="cv-say">This sticky isn’t here any more.</p> : <Wait lines={3} />}</main>;
  return (
    <main ref={room} tabIndex={-1} className="cv cv-alone" data-paper={s.color} aria-label={name} onKeyDown={(e) => { if (canEdit && e.target === e.currentTarget && isEnterKey(e)) { e.preventDefault(); setWriting(true); } }}>
      <Words text={s.text} writing={writing} onText={(t) => write(s.path, t)} onWriting={setWriting} />
      <footer>
        {canEdit && <Papers value={s.color} onPick={(c) => paint(s.path, c)} />}
        {canEdit && <Tool icon="task" name="Add a line to tick" onClick={() => { write(s.path, s.text.trim() ? `${s.text.trimEnd()}\n- [ ] ` : '- [ ] '); setWriting(true); }} />}
        {id && <Tool icon="pin" name={top ? 'It stays over other windows' : 'Keep it over other windows'} aria-pressed={top} onClick={() => void window.nv.stickies.toggleOnTop(!top).then((r) => setTop(r.alwaysOnTop), showError)} />}
        <Btn kind="quiet" onClick={() => void window.nv.stickies.openInMain(s.path).catch(showError)}>Open the note</Btn>
      </footer>
    </main>
  );
}
