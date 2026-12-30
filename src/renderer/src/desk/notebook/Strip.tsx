// Over a notebook's page, on the desk: the notebook's name, a tab for each of its sections in the section's colour, a
// place for a new one, and the way to all the notes. On the list of all the notes the same strip leads back.

import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type HTMLAttributes, type KeyboardEvent, type MouseEvent } from 'react';
import { tabsThatFit, type NotebookSection } from '../../../../shared/notebooks';
import { Icon } from '../../components/Icon';
import { openMenu } from '../../components/Menu';
import * as A from '../../state/actions';
import { useNotebook, useNotebooks } from '../../state/notebooks';
import { useApp } from '../../state/store';
import type { TabState, Where } from '../../state/workspace';
import { PATHS } from '../paths';
import { useNoteRows } from '../work/notes';
import { goSection, newSection, putSection, renameFolder, takeIn } from './acts';
import { LIST_WIDE, type Frame } from './frame';
import { INK } from './ink';
import { askNotebook, bookMenu, newBookItems, sectionMenu, showAll } from './menus';

const SECTION = 'application/x-nv-section';
const GAP = 4;
const MORE = 104;
const whereOf = (e: { ctrlKey: boolean; metaKey: boolean; button?: number }): Where => (e.ctrlKey || e.metaKey || e.button === 1 ? 'beside' : 'turn');

/** A name being typed where the tab will stand. */
function Naming({ value = '', what, onDone }: { value?: string; what: string; onDone(name: string | null): void }) {
  const over = useRef(false);
  const end = (name: string | null) => {
    if (over.current) return;
    over.current = true;
    onDone(name?.trim() || null);
  };
  return (
    <input
      className="nb-naming"
      autoFocus
      defaultValue={value}
      placeholder={what}
      aria-label={what}
      maxLength={80}
      spellCheck={false}
      onFocus={(e) => e.target.select()}
      onBlur={(e) => end(e.target.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) end(e.currentTarget.value);
        else if (e.key === 'Escape') end(null);
      }}
    />
  );
}

export function Strip({ tab, frame, x, width, listed, pages, over, onOver, press }: { tab: TabState; frame: Frame; x: number; width: number; /** The pages are down its side, under its name. */ listed: boolean; /** They wait behind a button. */ pages: boolean; over: boolean; onOver(on: boolean): void; press: HTMLAttributes<HTMLElement> }) {
  const canEdit = useApp((s) => s.canEdit);
  const none = !useNotebooks().length;
  const book = useNotebook(frame.book);
  const rows = useNoteRows();
  const count = useMemo(() => rows.filter((r) => !r.quiet).length, [rows]);
  const sections = book?.sections ?? [];
  const at = sections.findIndex((s) => s.folder === frame.section);

  // ── Which of them there is room for ──
  const measured = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLElement>(null);
  const [shown, setShown] = useState<number[]>([]);
  const key = sections.map((s) => s.name).join('\n');
  useLayoutEffect(() => {
    const [all, room] = [measured.current, bar.current];
    if (!all || !room) return;
    const fit = () => {
      const widths = [...all.children].map((t) => (t as HTMLElement).offsetWidth);
      const next = tabsThatFit(widths, room.clientWidth, MORE, GAP, at);
      setShown((was) => (was.join() === next.join() ? was : next));
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(all);
    watch.observe(room);
    return () => watch.disconnect();
  }, [key, at]);
  const hidden = sections.filter((_, i) => !shown.includes(i));

  const [naming, setNaming] = useState<string | null>(null);
  const [drop, setDrop] = useState<string | null>(null);
  const rename = (s: NotebookSection) => setNaming(s.folder);
  const go = (s: NotebookSection) => (e: MouseEvent) => goSection(s, whereOf(e));

  const onKey = (s: NotebookSection) => (e: KeyboardEvent<HTMLElement>) => {
    const i = sections.indexOf(s);
    const by = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (e.key === 'F2' && !s.loose && canEdit) rename(s);
    else if (e.key === 'Delete' && !s.loose && canEdit) void A.trashPath(s.folder);
    else if (by && e.altKey) canEdit && (by < 0 ? i > 0 : i < sections.length - 1) && void putSection(book!, s, sections[by < 0 ? i - 1 : i + 2] ?? null);
    else if (by) (e.currentTarget[by < 0 ? 'previousElementSibling' : 'nextElementSibling'] as HTMLElement | null)?.focus();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  /** A page let go on a tab goes to that section; a tab let go on another stands before it. */
  const landing = (s: NotebookSection) => ({
    onDragOver: (e: DragEvent) => {
      const { types } = e.dataTransfer;
      if (!canEdit || !(types.includes(SECTION) || types.includes(PATHS) || types.includes('Files'))) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = types.includes('Files') && !types.includes(PATHS) ? 'copy' : 'move';
      setDrop(s.folder);
    },
    onDragLeave: () => setDrop((d) => (d === s.folder ? null : d)),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setDrop(null);
      const moved = sections.find((x) => x.folder === e.dataTransfer.getData(SECTION));
      if (moved) return void (moved !== s && putSection(book!, moved, s));
      void takeIn(e.dataTransfer, s);
    },
  });

  const all = !frame.section && tab.type === 'type';
  return (
    <div className="nb-strip" data-listed={listed || undefined} style={{ '--x': `${x}px`, '--w': `${width}px`, '--nb-list': `${LIST_WIDE}px` } as CSSProperties} {...press}>
      {book ? (
        <button type="button" className="nb-name" aria-haspopup="menu" title="Change notebook, or make another" onClick={(e) => openMenu(e.currentTarget, bookMenu(all ? null : book.folder, !!frame.section))}>
          <span>{book.name}</span>
          <Icon name="chevronDown" size={17} />
        </button>
      ) : none ? (
        <div className="nb-first">
          <button type="button" className="nb-door" disabled={!canEdit} onClick={() => void askNotebook()}><Icon name="plus" size={15} />New notebook</button>
          <button type="button" className="nb-door" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, newBookItems().slice(1))}>More ways to start one<Icon name="chevronDown" size={14} /></button>
        </div>
      ) : null}
      {frame.section && pages && (
        <button type="button" className="nb-door nb-pages" aria-expanded={over} title="The pages of this section" onClick={() => onOver(!over)}><Icon name="list" size={15} />Pages</button>
      )}
      <nav ref={bar} className="nb-tabs" data-own-keys aria-label={book ? `Sections of ${book.name}` : undefined}>
        {sections.map((s, i) =>
          !shown.includes(i) ? null : naming === s.folder ? (
            <Naming key={s.folder} value={s.name} what="Name of the section" onDone={(name) => (setNaming(null), name && void renameFolder(s.folder, name))} />
          ) : (
            <button
              key={s.folder}
              type="button"
              className="nb-tab"
              aria-current={i === at ? 'page' : undefined}
              data-long={s.name.length > 26 || undefined}
              data-drop={drop === s.folder || undefined}
              style={{ '--c': INK[s.colour] } as CSSProperties}
              title={s.loose ? 'The pages in no section' : undefined}
              draggable={canEdit && !s.loose}
              onDragStart={(e) => {
                e.dataTransfer.setData(SECTION, s.folder);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onClick={go(s)}
              onAuxClick={(e) => e.button === 1 && go(s)(e)}
              onDoubleClick={() => i === at && !s.loose && canEdit && rename(s)}
              onContextMenu={(e) => (e.preventDefault(), openMenu(e, sectionMenu(book!, s, () => rename(s))))}
              onKeyDown={onKey(s)}
              {...landing(s)}
            >
              {s.name}
            </button>
          ),
        )}
        {hidden.length > 0 && <button type="button" className="nb-door" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, hidden.map((s) => ({ label: s.name, swatch: INK[s.colour], run: () => goSection(s) })))}>{hidden.length} more<Icon name="chevronDown" size={14} /></button>}
        {book && canEdit && (naming === '' ? <Naming what="Name of the new section" onDone={(name) => (setNaming(null), name && void newSection(book, name))} /> : <button type="button" className="nb-plus" title="New section" aria-label="New section" onClick={() => setNaming('')}><Icon name="plus" size={17} /></button>)}
      </nav>
      <button type="button" className="nb-all" aria-current={all ? 'page' : undefined} title="Every note, in a notebook or not" onClick={(e) => showAll(whereOf(e))}>
        All notes <small>{count.toLocaleString('en-AU')}</small>
      </button>
      <div ref={measured} className="nb-measure" aria-hidden="true" inert>
        {sections.map((s, i) => <span key={s.folder} className="nb-tab" aria-current={i === at ? 'page' : undefined} data-long={s.name.length > 26 || undefined}>{s.name}</span>)}
      </div>
    </div>
  );
}
