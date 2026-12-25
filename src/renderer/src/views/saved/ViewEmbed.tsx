// A view inside a note: ![[Reading list.view.json]] draws it in place, up to 20 of its notes, their values changed where
// they stand. Live Preview, Reading and canvases each draw it into a small root of its own (editor/widgets.ts,
// lib/hydrate.ts). It reads the notes from the index in memory, so it stays current as they change.

import { useMemo, type MouseEvent } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readViewFile } from '../../../../shared/base-file';
import { FIELD_TITLE, summarize, viewName, type ViewDef } from '../../../../shared/views';
import { Grid } from '../../desk/sheets/view/Grid';
import { Cards, List } from '../../desk/sheets/view/Lines';
import { useNoteBook } from '../../desk/sheets/view/notes';
import { totalWords } from '../../desk/sheets/view/totals';
import { useNotes } from '../../desk/sheets/view/useNotes';
import { useViewFile } from '../../desk/sheets/view/useViewFile';
import * as A from '../../state/actions';
import { useReading } from '../../state/store';

/** The most notes a view on a note draws; the rest are one press away. */
export const EMBED_ROWS = 20;

/** A view file's words as a view: a .view.json file, or one of a .base file's views (by the name after #). */
export const readEmbedded = (path: string, text: string, part?: string): { def: ViewDef; problem: string | null; where?: string[] } => readViewFile(path, text, part);

export function ViewEmbed({ path, part }: { path: string; part?: string }) {
  const { text, failed } = useViewFile(path);
  const reading = useReading();
  const { def, problem, where } = useMemo(() => readEmbedded(path, text ?? '', part), [path, text, part]);
  const notes = useNotes(def, where);
  const book = useNoteBook(def, notes);
  const { rows } = notes;
  const groups = useMemo(() => [{ key: '', label: '', rows: rows.slice(0, EMBED_ROWS) }], [rows]);
  const { layout } = def;
  // A board or a month reads here as a table of what its cards show.
  const cols = useMemo(() => (layout === 'table' ? def.columns : [layout === 'board' ? def.groupBy : layout === 'calendar' || layout === 'timeline' ? def.dateProp : undefined, ...(def.cardProps.length ? def.cardProps : def.columns)]).filter((c, i, all): c is string => !!c && c !== FIELD_TITLE && all.indexOf(c) === i), [def, layout]);
  const name = part ?? viewName(path);
  const open = (e: MouseEvent) => A.openPath(path, { where: e.ctrlKey || e.metaKey ? 'tab' : 'current', heading: part });
  return (
    <section className="nv-view-embed rc rc-embed" aria-label={name}>
      <header>
        <button type="button" className="rc-go" onClick={open} title="Open the view">{name}</button>
        {text !== null && rows.length > 0 && <span className="d-count">{rows.length > EMBED_ROWS ? `The first ${EMBED_ROWS} of ${rows.length}` : rows.length}</span>}
      </header>
      {failed || (text !== null && !reading && !rows.length) ? (
        <p className="d-said">{failed ? `This view can’t be opened. ${failed}` : (problem ?? 'Nothing in this view yet.')}</p>
      ) : text === null || reading ? null : layout === 'cards' || layout === 'gallery' ? (
        <Cards book={book} groups={groups} cols={cols} />
      ) : layout === 'list' ? (
        <List book={book} groups={groups} cols={cols} />
      ) : (
        <Grid book={book} name={name} groups={groups} cols={cols} widths={`${path}#${part ?? ''}`} total={(c) => (def.summaries[c] ? totalWords(summarize(rows, c, def.summaries[c]), def.summaries[c]) : '')} />
      )}
    </section>
  );
}

const roots = new Map<HTMLElement, Root>();

/** Draws a view into an element (a Live Preview widget, a Reading page); call the answer to take it away again. */
export function mountViewEmbed(el: HTMLElement, path: string, part?: string): () => void {
  // Those whose page has gone (Reading drawn again) are let go of first.
  for (const [other, root] of roots) {
    if (other.isConnected) continue;
    root.unmount();
    roots.delete(other);
  }
  const root = createRoot(el);
  roots.set(el, root);
  root.render(<ViewEmbed path={path} part={part || undefined} />);
  // Unmounting during React's own render is refused; a moment later is fine.
  return () => queueMicrotask(() => (root.unmount(), roots.delete(el)));
}
