// A page with nothing of its own yet still has something on it: what it is for, and beside that the notes it could begin
// with, from the folder as it stands. Nothing here is made up, and pressing one is the first step.

import { useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react';
import { shortWhen } from '../../../../shared/notes-list';
import { isPrivatePath } from '../../../../shared/private';
import type { NoteMeta } from '../../../../shared/types';
import * as A from '../../state/actions';
import { useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { sheetName } from '../names';
import { plainLine } from '../words';
import { saidTitle } from '../work/notes';
import { Btn, Cell, type Col, Ledger, None, Part, Row } from './parts';

export function Begin({ title, act, say, children }: { title: string; act?: ReactNode; say: ReactNode; children?: ReactNode }) {
  return (
    <div className="d-begin">
      <None title={title} act={act}>{say}</None>
      <div className="d-begin-with">{children}</div>
    </div>
  );
}

/** About how long a note takes to read, by its size on the disk. */
const minutes = (n: NoteMeta): number => Math.round(n.size / 6 / 220);

const COLS: Col[] = [
  { id: 'name', label: 'Note', w: 'minmax(0, 1fr)' },
  { id: 'where', label: 'Folder', w: 'minmax(0, .5fr)', from: 'l' },
  { id: 'when', label: 'Changed', w: '84px', end: true },
  { id: 'does', w: 'max-content', end: true },
];
/** The notes worked on last, each opened by its name; `does` is what this page would do with one. Or the `long` ones, by
 *  how long each takes to read. */
export function Lately({ name, most = 14, does, onOpen, not, long }: { name: string; long?: boolean; most?: number; does?: { label: string; run(path: string): void }; onOpen?(path: string, e: MouseEvent): void; not?: ReadonlySet<string> }) {
  const notes = useApp((s) => s.notes);
  const canEdit = useApp((s) => s.canEdit);
  const last = useMemo(() => {
    // Twenty projects each keep a page called History: the first is a way in, the rest are the same word again.
    const said = new Set<string>();
    const once = (n: NoteMeta) => ((name) => !said.has(name) && !!said.add(name))(saidTitle(n.title, n.label).toLowerCase());
    return notes.filter((n) => !isPrivatePath(n.path) && !not?.has(n.path) && !/(^|\/)templates?\//i.test(n.path)).toSorted((a, b) => (long ? b.size - a.size : b.mtime - a.mtime)).filter(once).slice(0, most);
  }, [notes, not, most, long]);
  if (!last.length) return null;
  const cols = (does && canEdit ? COLS : COLS.slice(0, 3)).map((c) => (long && c.id === 'when' ? { ...c, label: 'To read', w: '104px' } : c));
  return (
    <Part name={name}>
      <Ledger name={name} cols={cols}>
        {last.map((n) => (
          <Row
            key={n.path}
            name={saidTitle(n.title, n.label)}
            title={n.path}
            onOpen={(e) => (onOpen ? onOpen(n.path, e) : A.openPath(n.path, { where: A.whereOf(e) }))}
            cells={<>
              <Cell from="l">{A.folderOf(n.path).split('/').slice(-2).join(' / ')}</Cell>
              <Cell end>{long ? (minutes(n) > 1 ? `${minutes(n)} minutes` : 'A minute') : shortWhen(n.mtime)}</Cell>
              {does && canEdit && <Cell end><Btn kind="quiet" onClick={() => does.run(n.path)}>{does.label}</Btn></Cell>}
            </>}
          />
        ))}
      </Ledger>
    </Part>
  );
}

/** The sheets lying on the desk, by name and by where each is kept. */
export function OnDesk({ of, name }: { of: readonly TabState[]; name: string }) {
  if (!of.length) return null;
  return (
    <Part name={name} count={of.length}>
      <Ledger name={name} cols={COLS.slice(0, 2)}>
        {of.map((t) => <Row key={t.id} name={sheetName(t)} cells={<Cell from="l">{t.path && t.type === 'note' ? A.folderOf(t.path).split('/').slice(-2).join(' / ') : 'A page of Ironleaf'}</Cell>} />)}
      </Ledger>
    </Part>
  );
}

/** An address by the words in it. */
const slug = (url: string): string => {
  const at = new URL(url).pathname;
  let words = at;
  try { words = decodeURIComponent(at); } catch { /* as it is written */ }
  return words.replace(/^\/|\/$|\.html?$/g, '').replace(/[-_]+/g, ' ');
};

const URL_IN = /https?:\/\/[^\s<>()[\]"'`|\\]+[^\s<>()[\]"'`|\\.,;:!?]/g;
/** The pages on the web that the notes point to, the newest notes first, one to a site: any of them can be read here. */
export function LinksKept({ name, onAdd }: { name: string; onAdd(url: string): void }) {
  const byPath = useApp((s) => s.byPath);
  const [found, setFound] = useState<{ url: string; site: string; line: string; path: string }[]>([]);
  useEffect(() => {
    let live = true;
    void window.nv.index.search('https').then((hits) => {
      const seen = new Set<string>();
      const out: typeof found = [];
      for (const h of hits.filter((x) => !x.meaning && !isPrivatePath(x.path)).toSorted((a, b) => b.mtime - a.mtime))
        for (const s of h.snippets)
          for (const [url] of s.text.matchAll(URL_IN)) {
            let at: URL;
            try { at = new URL(url); } catch { continue; }
            const site = at.hostname.replace(/^www\./, '');
            // An address inside a house or a company is no page to read, and a bare front door says nothing.
            if (at.pathname.length < 4 || !/\.[a-z]{2,}$/i.test(site) || /(^|\.)(local|lan|internal|localhost)$/i.test(site) || seen.has(url) || out.filter((x) => x.site === site).length > 1) continue;
            seen.add(url);
            // Called by the words it was linked with, or by its line when that is a short one; else by its address.
            const linked = s.text.match(/\[([^\]]{3,90})\]\(([^)\s]+)\)/g)?.find((l) => l.includes(url))?.replace(/^\[|\]\([\s\S]*$/g, '');
            const rest = plainLine(s.text).replace(URL_IN, '').replace(/^[\s:–—,-]+|[\s:–—,-]+$/g, '');
            // A long address of words is an article; any other bare one is a machine's.
            const said = linked && !/https?:/.test(linked) ? linked : rest.length > 3 && rest.length < 90 && !/…|\.\.\.|:\d/.test(rest) ? rest : '';
            if (!said && !/(?:[a-z]{2,}-){3,}[a-z]/i.test(at.pathname)) continue;
            out.push({ url, site, line: said, path: h.path });
          }
      if (live) setFound(out.slice(0, 12));
    }, () => {});
    return () => void (live = false);
  }, []);
  if (!found.length) return null;
  return (
    <Part name={name}>
      <Ledger name={name} cols={[{ id: 'name', label: 'Page', w: 'minmax(0, 1fr)' }, { id: 'where', label: 'In the note', w: 'minmax(0, .5fr)', from: 'l' }, { id: 'does', w: 'max-content', end: true }]}>
        {found.map((f) => {
          const n = byPath.get(f.path);
          return (
            <Row
              key={f.url}
              name={f.line || f.site}
              say={f.line ? f.site : slug(f.url)}
              title={f.url}
              onOpen={() => onAdd(f.url)}
              cells={<>
                <Cell from="l">{n ? saidTitle(n.title, n.label) : A.titleOf(f.path)}</Cell>
                <Cell end><Btn kind="quiet" onClick={() => onAdd(f.url)}>Read later</Btn></Cell>
              </>}
            />
          );
        })}
      </Ledger>
    </Part>
  );
}
