// The pages of a section, down the side of the one that is open: a new one at the top, each with its name and one small
// line, and the pages under a page set in beneath it.

import { useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent, type MouseEvent } from 'react';
import { madeDay } from '../../../../shared/hub';
import { isFreePage, pageSays, pagesIn, type Notebook, type NotebookPage, type NotebookSection } from '../../../../shared/notebooks';
import { plural } from '../../../../shared/words';
import { Icon } from '../../components/Icon';
import { openMenu } from '../../components/Menu';
import { breakable } from '../../lib/fileNames';
import { shownInPlace, writeLink } from '../../lib/links';
import * as A from '../../state/actions';
import { newNoteFromTemplate } from '../../state/templates';
import { foldPage, useFolded } from '../../state/notebooks';
import { useApp } from '../../state/store';
import { useTicks } from '../work/jobs';
import { PATHS } from '../paths';
import { nestPage, newPage, stepPage, takeIn } from './acts';
import { pageMenu } from './menus';

/** The page being made is given its name on the page itself; one renamed from the list, here. */
function Renaming({ page, onDone }: { page: NotebookPage; onDone(): void }) {
  const over = useRef(false);
  const end = (name: string | null) => {
    if (over.current) return;
    over.current = true;
    onDone();
    if (name?.trim() && name.trim() !== A.titleOf(page.path)) void A.renamePath(page.path, name.trim());
  };
  return <input className="nb-naming" autoFocus defaultValue={A.titleOf(page.path)} aria-label="Name of the page" onFocus={(e) => e.target.select()} onBlur={(e) => end(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.nativeEvent.isComposing) end(e.currentTarget.value); else if (e.key === 'Escape') end(null); }} />;
}

export function Pages({ book, section, open, over, onChosen }: { book: Notebook; section: NotebookSection; open?: string; over?: boolean; onChosen?(): void }) {
  const canEdit = useApp((s) => s.canEdit);
  const byPath = useApp((s) => s.byPath);
  const revision = useApp((s) => s.revision);
  const ticks = useTicks();
  const folded = useFolded();
  const list = useRef<HTMLUListElement>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ path: string; side: 'before' | 'after' } | null>(null);
  const [focus, setFocus] = useState<string | null>(null);

  const all = useMemo(() => pagesIn(section), [section]);
  const mother = useMemo(() => new Map(all.flatMap((p) => p.children.map((c) => [c.path, p] as const))), [all]);
  /** What the open page is under is never folded over it. */
  const above = useMemo(() => {
    const out = new Set<string>();
    for (let p = open && mother.get(open); p; p = mother.get(p.path)) out.add(p.path);
    return out;
  }, [mother, open]);
  const rows = useMemo(() => {
    const out: { page: NotebookPage; deep: number; shut: boolean }[] = [];
    const walk = (pages: readonly NotebookPage[], deep: number) => {
      for (const page of pages) {
        const shut = page.children.length > 0 && folded.includes(page.path) && !above.has(page.path);
        out.push({ page, deep, shut });
        if (!shut) walk(page.children, deep + 1);
      }
    };
    walk(section.pages, 0);
    return out;
  }, [section, folded, above]);

  useEffect(() => { void list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }); }, [open, section.folder]);

  const now = useMemo(() => new Date(), [revision, section]);
  const says = (p: NotebookPage): string => {
    const note = byPath.get(p.path);
    return pageSays({ free: isFreePage(note?.props), canvas: /\.canvas$/i.test(p.path), mtime: p.mtime, day: note && madeDay(note) }, ticks.get(p.path), now);
  };
  const go = (p: NotebookPage) => (e: MouseEvent) => {
    A.openPath(p.path, { where: e.button === 1 || e.ctrlKey || e.metaKey ? 'beside' : 'turn' });
    onChosen?.();
  };
  const onKey = (p: NotebookPage, i: number) => (e: KeyboardEvent<HTMLElement>) => {
    const to = (n: number) => list.current?.querySelector<HTMLElement>(`[data-path="${CSS.escape(rows[Math.max(0, Math.min(rows.length - 1, n))].page.path)}"]`)?.focus();
    const alter = e.altKey && canEdit;
    if (e.key === 'ArrowDown') alter ? void stepPage(p, book, 1) : to(i + 1);
    else if (e.key === 'ArrowUp') alter ? void stepPage(p, book, -1) : to(i - 1);
    else if (e.key === 'ArrowRight') alter ? void nestPage(p, section, true) : rows[i].shut ? foldPage(p.path, false) : p.children.length && to(i + 1);
    else if (e.key === 'ArrowLeft') alter ? void nestPage(p, section, false) : p.children.length && !rows[i].shut ? foldPage(p.path, true) : to(rows.findIndex((r) => r.page === mother.get(p.path)));
    else if (e.key === 'Home') to(0);
    else if (e.key === 'End') to(rows.length - 1);
    else if (e.key === 'F2' && canEdit) setRenaming(p.path);
    else if (e.key === 'Delete' && canEdit) void A.trashPath(p.path);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const could = (e: DragEvent) => canEdit && (e.dataTransfer.types.includes(PATHS) || e.dataTransfer.types.includes('Files'));
  const onOver = (p: NotebookPage) => (e: DragEvent) => {
    if (!could(e)) return;
    e.preventDefault();
    e.stopPropagation();
    const box = e.currentTarget.getBoundingClientRect();
    const side = e.clientY < box.top + box.height / 2 ? 'before' : 'after';
    setDrop((d) => (d?.path === p.path && d.side === side ? d : { path: p.path, side }));
  };

  const make = (free?: boolean) => (void newPage(section, { free }), onChosen?.());
  return (
    <aside
      className="nb-list"
      data-over={over || undefined}
      aria-label={`Pages in ${section.name}`}
      onDragOver={(e) => could(e) && (e.preventDefault(), e.stopPropagation())}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDrop(null)}
      onDrop={(e) => {
        if (!could(e)) return;
        e.preventDefault();
        e.stopPropagation();
        const beside = drop && all.find((p) => p.path === drop.path);
        setDrop(null);
        void takeIn(e.dataTransfer, section, beside ? { page: beside, side: drop.side } : undefined);
      }}
    >
      <div className="nb-new">
        <button type="button" disabled={!canEdit} onClick={() => make()}><Icon name="plus" size={15} />New page</button>
        <button
          type="button"
          disabled={!canEdit}
          title="Another kind of page"
          aria-label="Another kind of page"
          aria-haspopup="menu"
          onClick={(e) =>
            openMenu(e.currentTarget, [
              { label: 'New page', icon: 'file', hint: 'Written from top to bottom', run: () => make() },
              { label: 'New free page', icon: 'freePage', hint: 'Click anywhere and type', run: () => make(true) },
              { label: 'New page from a template…', icon: 'template', run: () => void newNoteFromTemplate({ folder: section.folder }) },
            ])
          }
        >
          <Icon name="chevronDown" size={15} />
        </button>
      </div>
      <ul ref={list} className="nb-pages-in d-scroll" role="tree" aria-label={`Pages in ${section.name}`} data-own-keys>
        {rows.map(({ page: p, deep, shut }, i) => {
          const here = p.path === open;
          return (
            <li key={p.path} role="none" style={{ '--deep': Math.min(deep, 4) } as CSSProperties} data-drop={drop?.path === p.path ? drop.side : undefined} onDragOver={onOver(p)}>
              {renaming === p.path ? (
                <Renaming page={p} onDone={() => setRenaming(null)} />
              ) : (
                <button
                  type="button"
                  role="treeitem"
                  className="nb-pg"
                  data-path={p.path}
                  data-more={p.children.length > 0 || undefined}
                  aria-current={here ? 'page' : undefined}
                  aria-selected={here}
                  aria-level={deep + 1}
                  aria-expanded={p.children.length ? !shut : undefined}
                  tabIndex={(focus && rows.some((r) => r.page.path === focus) ? focus : (open ?? rows[0]?.page.path)) === p.path ? 0 : -1}
                  draggable={canEdit}
                  onFocus={() => setFocus(p.path)}
                  onDragStart={(e) => {
                    e.dataTransfer.setData(PATHS, p.path);
                    e.dataTransfer.setData('text/plain', writeLink(p.path, undefined, { embed: shownInPlace(p.path) }));
                    e.dataTransfer.effectAllowed = 'copyMove';
                  }}
                  onDragEnd={() => setDrop(null)}
                  onClick={go(p)}
                  onAuxClick={(e) => e.button === 1 && go(p)(e)}
                  onContextMenu={(e) => (e.preventDefault(), openMenu(e, pageMenu(book, section, p, () => setRenaming(p.path))))}
                  onKeyDown={onKey(p, i)}
                >
                  <b>{breakable(p.label)}</b>
                  <small>{says(p)}</small>
                  {isFreePage(byPath.get(p.path)?.props) ? <Icon name="freePage" size={17} /> : /\.canvas$/i.test(p.path) ? <Icon name="canvas" size={17} /> : null}
                </button>
              )}
              {p.children.length > 0 && !renaming && (
                <button type="button" className="nb-fold" tabIndex={-1} data-open={!shut || undefined} disabled={above.has(p.path)} title={shut ? 'Show the pages under it' : 'Fold the pages under it away'} aria-label={shut ? `Show the pages under ${p.label}` : `Fold the pages under ${p.label} away`} onClick={() => foldPage(p.path, !shut)}>
                  <Icon name="chevronDown" size={15} />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {!all.length && <p className="nb-empty">No pages in this section yet.</p>}
      {section.files.length > 0 && (
        <button type="button" className="nb-door nb-files" aria-haspopup="menu" title="What else is kept with these pages" onClick={(e) => openMenu(e.currentTarget, section.files.map((f) => ({ label: A.nameOf(f), icon: 'file' as const, run: () => A.openPath(f) })))}>
          <Icon name="paperclip" size={15} />{plural(section.files.length, 'file')}
        </button>
      )}
    </aside>
  );
}
