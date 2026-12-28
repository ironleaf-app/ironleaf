// Stickies: small slips of coloured paper on the sheet, each a note in Inbox/Stickies. Write on one where it lies, drag
// it to another place, pop it out over other windows, or turn it into a note or a task.

import { useEffect, useMemo, useRef, useState } from 'react';
import { isStickyPopout } from '../../../../shared/popout';
import { isStickyPath, stickyToNoteContent, stickyToTaskLine, type StickyColor, type StickyNote } from '../../../../shared/stickies';
import { plural } from '../../../../shared/words';
import { openMenu, type MenuItem } from '../../components/Menu';
import { POPOUT } from '../../lib/popout';
import * as A from '../../state/actions';
import { docs } from '../../state/docs';
import { showError, toast, useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { Find, None, SheetPage, Tool, Wait } from '../kit/parts';
import type { SheetProps } from '../sheet';
import { PATHS } from '../Sheets';
import { Alone, PAPER, Papers, useStickies, Words } from './stickies/Sticky';
import { keepOrder, moved } from './stickies/words';

const TASKS = 'Inbox/Tasks.md';

async function toTask(s: StickyNote) {
  try {
    const before = await docs.readThrough(TASKS).catch(() => null);
    const next = `${(before ?? '# Tasks').trimEnd()}\n${stickyToTaskLine(s)}\n`;
    if (before === null) await window.nv.notes.create(TASKS, next);
    else await docs.writeThrough(TASKS, next, 'sticky-task');
    toast('It’s a task now, in Inbox, Tasks.', { label: 'Open', run: () => A.openPath(TASKS, { where: 'beside' }) });
  } catch (e) {
    showError(e);
  }
}
const toNote = (s: StickyNote) => {
  const { title, markdown } = stickyToNoteContent(s);
  void A.newNote('', 'beside', markdown, title);
};
const popOut = (s: StickyNote) => void window.nv.stickies.pinWindow({ id: s.slug, color: s.color, alwaysOnTop: true }).catch(showError);

function Wall({ tab }: { tab: TabState }) {
  const canEdit = useApp((s) => s.canEdit);
  const { list, setList, write, paint, flush, drop } = useStickies();
  const [writing, setWriting] = useState<string | null>(null);
  const [find, setFind] = useState('');
  const [only, setOnly] = useState<StickyColor | null>(null);
  const [next, setNext] = useState<StickyColor>('amber');
  const [drag, setDrag] = useState<{ path: string; over?: string } | null>(null);
  const wall = useRef<HTMLDivElement>(null);
  const shown = useMemo(() => {
    const words = find.trim().toLowerCase();
    return (list ?? []).filter((s) => (!only || s.color === only) && s.text.toLowerCase().includes(words));
  }, [list, find, only]);
  const used = new Set(list?.map((s) => s.color));

  // Opened for one sticky: that one is under the keys.
  const asked = tab.path && isStickyPath(tab.path) ? tab.path : undefined;
  const here = !!asked && !!list?.some((s) => s.path === asked);
  useEffect(() => {
    if (here) wall.current?.querySelector<HTMLElement>(`[data-path="${CSS.escape(asked!)}"]`)?.focus();
  }, [here, asked]);

  const add = async () => {
    setFind('');
    setOnly(null);
    try {
      const made = await window.nv.stickies.create({ text: '', color: next, pinned: true });
      const all = [made, ...(list ?? []).filter((s) => s.path !== made.path)];
      keepOrder(all);
      setList(all);
      setWriting(made.path);
    } catch (e) {
      showError(e);
    }
  };
  const move = (from: string, to: string | undefined) => {
    if (!list || !to || from === to) return;
    const all = moved(list, from, to);
    keepOrder(all);
    setList(all);
  };
  const done = (s: StickyNote) => {
    setWriting(null);
    // One left with nothing on it was never kept.
    if (!s.text.trim()) return void drop(s.path);
    flush();
    requestAnimationFrame(() => !document.activeElement?.closest('input, textarea') && wall.current?.querySelector<HTMLElement>(`[data-path="${CSS.escape(s.path)}"]`)?.focus());
  };
  const menu = (s: StickyNote): MenuItem[] => [
    { label: 'Turn it into a note', icon: 'notes', disabled: !canEdit, run: () => toNote(s) },
    { label: 'Turn it into a task', icon: 'task', disabled: !canEdit, run: () => void toTask(s) },
    { separator: true },
    { label: 'Pop it out over other windows', icon: 'external', run: () => popOut(s) },
    { label: 'Add a line to tick', icon: 'plus', disabled: !canEdit, run: () => { write(s.path, `${s.text.trimEnd()}\n- [ ] `); setWriting(s.path); } },
    { label: 'Paper', icon: 'palette', submenu: Object.entries(PAPER).map(([c, label]) => ({ label, checked: s.color === c, run: () => paint(s.path, c as StickyColor) })) },
    { separator: true },
    { label: 'Delete', icon: 'trash', hotkey: 'Delete', danger: true, disabled: !canEdit, run: () => void A.trashPath(s.path) },
  ];

  /** Arrows go from slip to slip as they lie; with Ctrl they carry it along. */
  const onKey = (e: React.KeyboardEvent, s: StickyNote) => {
    if (e.target !== e.currentTarget) return;
    const all = [...wall.current!.querySelectorAll<HTMLElement>('[data-path]')];
    const at = e.currentTarget.getBoundingClientRect();
    const i = all.indexOf(e.currentTarget as HTMLElement);
    const row = (up: boolean) => {
      const rows = all.map((el) => ({ el, r: el.getBoundingClientRect() })).filter(({ r }) => (up ? r.top < at.top - 8 : r.top > at.top + 8));
      const top = rows.length ? (up ? Math.max(...rows.map((x) => x.r.top)) : Math.min(...rows.map((x) => x.r.top))) : 0;
      return rows.filter((x) => Math.abs(x.r.top - top) < 8).sort((a, b) => Math.abs(a.r.left - at.left) - Math.abs(b.r.left - at.left))[0]?.el;
    };
    const to = e.key === 'ArrowLeft' ? all[i - 1] : e.key === 'ArrowRight' ? all[i + 1] : e.key === 'ArrowUp' ? row(true) : e.key === 'ArrowDown' ? row(false) : undefined;
    if (to && (e.ctrlKey || e.metaKey)) move(s.path, to.dataset.path);
    else if (to) to.focus();
    else if (e.key === 'Enter' && canEdit) setWriting(s.path);
    else if (e.key === 'Delete' && canEdit) {
      (all[i + 1] ?? all[i - 1])?.focus();
      void A.trashPath(s.path);
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <SheetPage
      tab={tab}
      room="wide"
      title="Sticky notes"
      lede={list && (list.length ? `${plural(list.length, 'slip', 'slips')} of paper. Each is a note in Inbox, Stickies.` : 'Small slips for what isn’t a note yet.')}
      acts={!!list && list.length > 5 && <><Find value={find} onChange={setFind} placeholder="Find a sticky" />{used.size > 1 && <span className="cv-colours" role="group" aria-label="Only this paper" data-of="paper">{(Object.keys(PAPER) as StickyColor[]).filter((c) => used.has(c)).map((c) => <button key={c} type="button" data-paper={c} title={`Only ${PAPER[c].toLowerCase()}`} aria-label={`Only ${PAPER[c].toLowerCase()}`} aria-pressed={only === c} onClick={() => setOnly(only === c ? null : c)} />)}</span>}</>}
    >
      {!list ? <Wait lines={4} /> : (
        <div ref={wall} className="cv-wall">
          {canEdit && !find && !only && (
            <div className="cv-paper" data-paper={next} data-new>
              <button type="button" onClick={() => void add()}>Write something down</button>
              <footer><Papers value={next} onPick={setNext} /></footer>
            </div>
          )}
          {shown.map((s) => (
            <article
              key={s.path} className="cv-paper" data-paper={s.color} data-path={s.path} tabIndex={0} aria-label={s.text || 'A new sticky'}
              data-over={(drag?.over === s.path && drag.path !== s.path) || undefined} data-lifted={drag?.path === s.path || undefined}
              draggable={canEdit && writing !== s.path}
              onKeyDown={(e) => onKey(e, s)}
              onContextMenu={(e) => { e.preventDefault(); openMenu(e, menu(s)); }}
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = 'copyMove';
                e.dataTransfer.setData(PATHS, s.path);
                e.dataTransfer.setData('text/plain', s.text);
                setDrag({ path: s.path });
              }}
              onDragOver={(e) => { if (drag) { e.preventDefault(); e.stopPropagation(); if (drag.over !== s.path) setDrag({ ...drag, over: s.path }); } }}
              onDrop={(e) => { if (drag) { e.preventDefault(); e.stopPropagation(); move(drag.path, s.path); } }}
              onDragEnd={() => setDrag(null)}
            >
              <Words text={s.text} writing={writing === s.path} onText={(t) => write(s.path, t)} onWriting={(on) => (on ? setWriting(s.path) : done(s))} />
              <footer onMouseDown={(e) => writing === s.path && e.preventDefault()}>
                {writing === s.path ? <Papers value={s.color} onPick={(c) => paint(s.path, c)} /> : <time>{new Date(s.updated).toLocaleDateString('en-AU', { day: 'numeric', month: 'long' })}</time>}
                {writing !== s.path && <span><Tool icon="external" name="Pop it out over other windows" onClick={() => popOut(s)} /><Tool icon="more" name="More" onClick={(e) => openMenu(e.currentTarget, menu(s))} /></span>}
              </footer>
            </article>
          ))}
          {!shown.length && (find || only) && <None title="None like that">No sticky has those words on it.</None>}
        </div>
      )}
    </SheetPage>
  );
}

export function StickiesSheet({ tab }: SheetProps) {
  const alone = POPOUT && !isStickyPopout(POPOUT) && POPOUT.type === 'stickies' ? POPOUT.path : undefined;
  return alone ? <Alone path={alone} /> : <Wall tab={tab} />;
}
