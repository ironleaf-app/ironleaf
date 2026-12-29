// Everything that says the words, from every place words are kept: notes and the lists in them, documents in a project's
// folder, pictures and PDFs, boards, comments, people, and what the app itself can do. One question, one answer, in parts.

import type { BackHit } from '../../../../../shared/before/types';
import { openBack } from '../../../parts/back/state';
import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { wanted } from '../../../../../shared/areas';
import { isBillsTablePath } from '../../../../../shared/bills-table';
import { docChain, type DocNode } from '../../../../../shared/doc-versions';
import { entityRefKey, type OmniHit } from '../../../../../shared/entity-ref';
import { filterHits, kindOfHit, metaForSearch, type HitMeta, type SearchFilters, type SearchKind } from '../../../../../shared/search-ask-87';
import { findPlain } from '../../../../../shared/plain-words';
import { plainLine, windowSnippet } from '../../../../../shared/snippet';
import { tableKindOfPath } from '../../../../../shared/system-tables';
import type { SearchHit } from '../../../../../shared/types';
import type { MenuItem } from '../../../components/Menu';
import { fileChainNodes, noteChainNodes } from '../../../lib/docNodes';
import { isDocPath } from '../../../lib/docPath';
import { errorMessage } from '../../../lib/errors';
import { saidName } from '../../../lib/fileNames';
import * as A from '../../../state/actions';
import { areaPlaces, quietPath, useAreas, usePick } from '../../../state/areas';
import { hotkeyOf, listedCommands, rememberSearch, runCommand } from '../../../state/commands';
import { openEntity } from '../../../state/entityNav';
import { markRanges, searchWords, showFileHit, showHitInFolder, openHitInProgram, useFileHits } from '../../../state/fileSearch';
import { useMeaningStatus } from '../../../state/meaningSearch';
import { fileMenu } from '../../../state/menus';
import { typeOfPath } from '../../../state/noteTypes';
import { openOcrHit, useOcrHits } from '../../../state/ocr';
import { omniSearch } from '../../../state/omni';
import { getState, useApp } from '../../../state/store';
import { workCall } from '../../../state/workModules';
import { saidTitle } from '../../work/notes';
import { factWords, placeWords, sayWords, sentence } from '../../words';

type Range = [number, number];
/** A line as read, with the words looked for in it. */
export interface Said {
  text: string;
  ranges: Range[];
  /** Its line in the note, or where in the document ("page 3"). */
  line?: number;
  where?: string;
}
export interface Found {
  key: string;
  name: string;
  lines: Said[];
  facts: string[];
  /** When it last changed. */
  at?: number;
  hint?: string;
  title?: string;
  /** The note Nearby shows for it. */
  note?: string;
  open(e: Pick<MouseEvent, 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>, line?: number): void;
  menu?(): MenuItem[];
}
export interface FoundPart {
  id: 'people' | 'notes' | 'near' | 'files' | 'named' | 'pictures' | 'boards' | 'comments' | 'backs' | 'does';
  name: string;
  say?: string;
  list: Found[];
}

/** Cut down round the first word looked for, so it is always in sight. */
const cut = (raw: string, ranges: Range[], line?: number, where?: string): Said => {
  const plain = plainLine(raw, ranges);
  // A row of a table reads as its cells, one after another. As long as it was, so what was found stays marked.
  const bars = (plain.text.match(/(?:^|\s)\|/g) ?? []).length > 1;
  const text = bars ? plain.text.replace(/\s\|\s/g, ',  ').replace(/^\s*\|/, (s) => ' '.repeat(s.length)).replace(/\|\s*$/, (s) => ' '.repeat(s.length)) : plain.text;
  return { ...windowSnippet(text, plain.ranges, 170, 60), ...(line === undefined ? {} : { line }), ...(where ? { where } : {}) };
};
const PROPERTY = /^([a-z][\w-]*):\s+(\S.*)$/;
/** A line of a note as it is read: a property in words ("Tags: roaster, maintenance"), and nothing that only repeats the note's own name. */
const noteLine = (s: SearchHit['snippets'][number], name: string, words: string[]): Said[] => {
  const prop = s.line < 80 ? PROPERTY.exec(s.text.trim()) : null;
  if (prop) {
    const value = prop[2].replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/[[\]{}]/g, '').replace(/(^|[\s,])["']|["'](?=$|[\s,])/g, '$1').trim();
    const text = `${sentence(prop[1].replace(/[_-]+/g, ' '))}: ${value}`;
    return [cut(text, markRanges(text, words), s.line)];
  }
  const said = cut(s.text, s.ranges, s.line);
  return said.text.trim().toLocaleLowerCase('en-AU') === name.toLocaleLowerCase('en-AU') ? [] : [said];
};
const folderWords = (path: string): string => path.split('/').slice(0, -1).join(' / ');
const times = (n: number): string[] => (n > 1 ? [`${n} times`] : []);
const onDisk = (folder: string, rel: string): string => `${folder}/${rel}`.replace(/[\\/]+/g, '/').toLowerCase();

/** A path to compare a document's versions by. */
const chainKey = (p: string) => p.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\.md$/i, '').toLowerCase();
/** A document kept as several files reads once, as its latest. One whose latest wasn't found stays, so its words can be. */
function latestOnly<T>(items: T[], pathOf: (t: T) => string, pool: ReadonlySet<string>, nodesFor: (t: T) => DocNode[]): T[] {
  if (pool.size < 2) return items;
  return items.filter((t) => {
    const nodes = nodesFor(t);
    const chain = docChain(nodes, pathOf(t));
    if (chain.latest) return true;
    let head: DocNode | null | undefined = chain.newer;
    for (let guard = 0; head && guard < 12; guard++) {
      const next = docChain(nodes, head.path);
      if (!next.newer) break;
      head = next.newer;
    }
    return !head || !pool.has(head.project ? `f:${head.project}::${chainKey(head.path)}` : `n:${chainKey(head.path)}`);
  });
}

interface ListRow { name: string; path: string; words: string }
/** A list kept in one note (systems, bills) gives each row that matched as something found in itself. */
async function withRows(hits: SearchHit[], q: string): Promise<SearchHit[]> {
  if (/["[\]():/-]/.test(q)) return hits;
  const [systems, bills] = await Promise.all([
    hits.some((h) => tableKindOfPath(h.path)) ? workCall<ListRow[]>('systems', 'search-rows', q).catch((): ListRow[] => []) : [],
    hits.some((h) => isBillsTablePath(h.path)) ? window.nv.recmod.billsSearch(q).catch((): ListRow[] => []) : [],
  ]);
  const rows = [...systems, ...bills];
  if (!rows.length) return hits;
  const words = q.split(/\s+/).filter((w) => w.length > 1);
  return hits.flatMap((h) => [
    h,
    ...rows.filter((r) => r.path.startsWith(`${h.path}#`)).map((r): SearchHit => {
      const text = factWords(r.words);
      return { path: r.path, title: r.name, score: h.score - 0.001, snippets: [{ line: 0, text, ranges: markRanges(text, words) }], matches: 1, mtime: h.mtime };
    }),
  ]);
}

/** Every word looked for, or the start of one, is in the name. */
const hasWords = (name: string, q: string): boolean => {
  const all = name.toLowerCase().split(/[^\p{L}\p{N}]+/u);
  const asked = q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return asked.length > 0 && asked.every((w) => all.some((x) => x.startsWith(w)));
};

export type Order = 'best' | 'name' | 'lately';
export interface Looking {
  query: string;
  capitals: boolean;
  filters: SearchFilters;
  order: Order;
  /** Templates and the Library's references too. */
  library: boolean;
}
export interface AllFound {
  parts: FoundPart[];
  /** Everything the words brought back, before it was narrowed: what the choices offer and count. */
  hits: SearchHit[];
  files: number;
  metaOf(hit: SearchHit): HitMeta;
  typeOf(path: string): string | undefined;
  /** Kept back because it is a template or a reference. */
  leftOut: number;
  words: string[];
  /** No note has the words as typed: these were looked for instead. */
  meant?: string;
  busy: boolean;
  wrong: string;
}

const KIND_WORDS: Partial<Record<SearchKind, string>> = { projects: 'Project', people: 'Person', meetings: 'Meeting' };

export function useFound({ query, capitals, filters, order, library }: Looking, again: number): AllFound {
  const q = query.trim();
  const revision = useApp((s) => s.revision);
  const byPath = useApp((s) => s.byPath);
  const meaning = useMeaningStatus();
  // Asked again as notes are read for their meaning, and once when that is done.
  const round = meaning ? `${meaning.mode}:${meaning.embedded}:${meaning.busy ? Math.floor(meaning.done / 25) : ''}` : '';
  const [raw, setRaw] = useState<{ q: string; hits: SearchHit[] }>({ q: '', hits: [] });
  const [omni, setOmni] = useState<OmniHit[]>([]);
  const [named, setNamed] = useState<OmniHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState('');
  const asked = capitals && q ? `match-case:(${q})` : q;

  useEffect(() => {
    rememberSearch(q);
    if (!q) {
      setRaw({ q, hits: [] });
      setOmni([]);
      setNamed([]);
      setBusy(false);
      return setWrong('');
    }
    let live = true;
    setBusy(true);
    setWrong('');
    const timer = setTimeout(() => {
      void window.nv.state.save('search', { query: q }).catch(() => undefined);
      void omniSearch(q, { kinds: ['canvas', 'comment', 'person', 'client'], limit: 15 }).then((r) => live && setOmni(r), () => live && setOmni([]));
      void omniSearch(q, { kinds: ['file', 'pdf'], limit: 60 }).then((r) => live && setNamed(r.filter((h) => hasWords(h.title, q))), () => live && setNamed([]));
      // Notes with the words in them come at once; the ones close in meaning follow when they have been worked out.
      let whole = false;
      void window.nv.index.search(asked, true).then((r) => withRows(r, q)).then((hits) => live && !whole && setRaw({ q, hits }), () => undefined);
      window.nv.index
        .search(asked)
        .then((r) => withRows(r, q))
        .then((hits) => {
          whole = true;
          if (!live) return;
          setRaw({ q, hits });
          if (hits[0]?.meant) void omniSearch(hits[0].meant, { kinds: ['canvas', 'comment', 'person', 'client'], limit: 15 }).then((r) => live && setOmni((was) => (was.length ? was : r)), () => undefined);
        }, (e) => live && setWrong(errorMessage(e)))
        .finally(() => live && setBusy(false));
    }, 140);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [q, asked, revision, round, again]);

  const meant = raw.q === q ? raw.hits[0]?.meant : undefined;
  const asTyped = useFileHits(asked, { limit: 80 });
  const putRight = useFileHits(meant && !asTyped.busy && !asTyped.hits.length ? meant : '', { limit: 80 });
  const fileHits = asTyped.hits.length || !meant ? asTyped : putRight;
  const [backs, setBacks] = useState<BackHit[]>([]);
  useEffect(() => {
    let live = true;
    if (!q) setBacks([]);
    else void window.nv.before.backs(q).then((r) => live && setBacks(r), () => live && setBacks([]));
    return () => void (live = false);
  }, [q, revision]);
  const pictures = useOcrHits(asked, { limit: 12 });
  const [fileNodes, setFileNodes] = useState<DocNode[]>([]);
  useEffect(() => {
    let live = true;
    void fileChainNodes().then((n) => live && setFileNodes(n));
    return () => void (live = false);
  }, [revision]);

  const areas = useAreas();
  const area = usePick('search');
  const words = useMemo(() => [...searchWords(q), ...(meant ? searchWords(meant) : [])], [q, meant]);
  const typeOf = (path: string) => typeOfPath(path)?.id;
  const metaOf = (h: SearchHit) => metaForSearch(h.path, h.title, typeOf(h.path), byPath.get(h.path)?.props);

  const parts = useMemo<FoundPart[]>(() => {
    if (!q) return [];
    const every = filters.kind === 'all';
    const sorted = <T,>(list: T[], name: (t: T) => string, at: (t: T) => number): T[] =>
      order === 'best' ? list : list.toSorted((a, b) => (order === 'name' ? name(a).localeCompare(name(b), 'en-AU') : at(b) - at(a)));

    const noteNodes = noteChainNodes();
    const kept = filterHits(raw.hits.filter((h) => wanted({ path: h.path, props: byPath.get(h.path)?.props }, areas ? area : 'all', areas?.areas ?? [], areaPlaces(), library)), metaOf, typeOf, filters, Date.now(), q);
    const pool = new Set([...kept.map((h) => `n:${chainKey(h.path)}`), ...fileHits.hits.map((h) => `f:${h.project}::${chainKey(h.rel)}`)]);
    const hits = filters.kind === 'files' ? [] : sorted(latestOnly(kept, (h) => h.path, pool, () => [...noteNodes, ...fileNodes]), (h) => h.title, (h) => h.mtime);
    const files = every || filters.kind === 'files' ? sorted(latestOnly(fileHits.hits, (h) => h.rel, pool, (h) => [...noteNodes, ...fileNodes.filter((n) => !n.project || n.project === h.project)]), (h) => h.name, (h) => h.modified) : [];

    const fromNote = (h: SearchHit): Found => {
      const note = byPath.get(h.path);
      const kind = KIND_WORDS[kindOfHit(h, typeOf)] ?? (isDocPath(h.path) ? 'Document' : undefined);
      return {
        key: h.path,
        name: saidTitle(h.title, note?.label),
        lines: h.snippets.flatMap((s) => noteLine(s, h.title, words)).slice(0, 3),
        facts: [folderWords(h.path.split('#')[0]) || 'Your notes', ...(kind ? [kind] : []), ...times(h.matches)],
        at: h.mtime,
        title: h.path,
        ...(note ? { note: h.path } : {}),
        open: (e, line) => A.openPath(h.path, { where: A.whereOf(e), ...(line === undefined || h.path.includes('#') ? {} : { line, span: 0 }) }),
        ...(note ? { menu: () => fileMenu(h.path) } : {}),
      };
    };
    const fromThing = (h: OmniHit): Found => {
      const say = sayWords(h.snippet ?? '', h.title);
      return {
        key: entityRefKey(h.ref),
        name: h.title,
        lines: say ? [cut(say, markRanges(say, words))] : [],
        facts: placeWords(h.subtitle).split(', ').filter((f) => f && f !== h.title),
        ...(h.ref.path && byPath.has(h.ref.path) ? { note: h.ref.path } : {}),
        open: (e) => openEntity(h.ref, { event: e }),
      };
    };
    const things = (kinds: string[]) => omni.filter((h) => kinds.includes(h.ref.kind));

    // The same person as a card and as a note is offered once, by the note.
    const listed = new Set(hits.map((h) => h.path));
    const people = every || filters.kind === 'people' ? things(['person', 'client']).filter((h) => !h.ref.path || !listed.has(h.ref.path)) : [];
    const commands = every ? listedCommands() : [];
    const byName = commands.filter((c) => q.toLowerCase().split(/\s+/).every((w) => c.name.toLowerCase().includes(w))).slice(0, 6);
    const does = byName.length ? byName : findPlain(q, commands, 4);
    const exact = does.some((c) => c.name.toLowerCase() === q.toLowerCase());
    const actions: FoundPart = { id: 'does', name: 'Something to do', list: does.map((c) => ({ key: c.id, name: c.name, lines: [], facts: [], hint: hotkeyOf(c), open: () => runCommand(c.id) })) };

    // A project's folder can be one of the notes' own: a PDF in it is listed once, with its project.
    const root = getState().vault?.path ?? '';
    const inProjects = new Set(files.map((h) => onDisk(h.folder, h.rel)));

    // Files called that, wherever they are kept. One already listed for the words in it isn't listed again.
    const read = new Set([...inProjects, ...(every ? pictures.hits.map((h) => onDisk(root, h.path)) : [])]);
    const calls = every || filters.kind === 'files' ? sorted(named.filter((h) => h.ref.path && !read.has(onDisk(root, h.ref.path))), (h) => h.title, () => 0) : [];

    const all: FoundPart[] = [
      ...(exact ? [actions] : []),
      { id: 'people', name: 'People and organisations', list: people.map(fromThing) },
      { id: 'notes', name: 'Notes', list: hits.filter((h) => !h.meaning).map(fromNote) },
      { id: 'near', name: 'About the same thing', say: 'These don’t use your words, but they are close in meaning.', list: hits.filter((h) => h.meaning).map(fromNote) },
      {
        id: 'files',
        name: 'Files in your projects',
        list: files.map((h) => ({
          key: `${h.project}|${h.rel}`,
          name: saidName(h.name),
          lines: h.snippets.slice(0, 3).map((s) => cut(s.text, s.ranges, undefined, s.where)),
          facts: [h.projectName, ...(h.rel.includes('/') ? [folderWords(h.rel)] : []), ...times(h.matches)],
          at: h.modified,
          title: h.rel,
          open: (e) => showFileHit(h, q, A.whereOf(e)),
          menu: () => [
            { label: 'Open in its own program', run: () => openHitInProgram(h) },
            { label: 'Show in its folder', run: () => showHitInFolder(h) },
            { label: 'Open the project', run: () => A.openPath(h.project) },
          ],
        })),
      },
      { id: 'named', name: 'Files with that name', list: calls.map((h) => ({ ...fromThing(h), name: saidTitle(h.title), lines: [], title: h.ref.path, menu: () => fileMenu(h.ref.path!) })) },
      {
        id: 'pictures',
        name: 'Pictures and PDFs',
        list: !every ? [] : pictures.hits.filter((h) => !inProjects.has(onDisk(root, h.path))).map((h) => ({
          key: `${h.path}|${h.page ?? 0}`,
          name: h.title,
          lines: h.snippets.slice(0, 3).map((s) => cut(s.text, s.ranges)),
          facts: [h.kind === 'pdf' ? (h.page ? `Page ${h.page}${h.own ? '' : ' of the scan'}` : 'Scan') : 'Picture', folderWords(h.path), ...times(h.matches)].filter(Boolean),
          at: h.mtime,
          title: h.path,
          open: () => openOcrHit(h, q),
          menu: () => fileMenu(h.path),
        })),
      },
      { id: 'backs', name: 'On the back of a page', say: 'Only you read these.', list: !every ? [] : backs.map((h) => ({ key: `back|${h.path}`, name: saidTitle(h.title, byPath.get(h.path)?.label), lines: h.lines.flatMap((l) => { const say = sayWords(l, h.title); return say ? [cut(say, markRanges(say, words))] : []; }), facts: [folderWords(h.path) || 'Your notes'], title: h.path, note: h.path, open: (e) => openBack(h.path, { where: A.whereOf(e) }), menu: () => fileMenu(h.path) })) },
      { id: 'boards', name: 'On canvases', list: every ? things(['canvas']).map(fromThing) : [] },
      { id: 'comments', name: 'In comments', list: every ? things(['comment']).map(fromThing) : [] },
      ...(exact ? [] : [actions]),
    ];
    return all.filter((p) => p.list.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- typeOf and metaOf read the notes beside the hits
  }, [q, raw, omni, named, backs, fileHits.hits, pictures.hits, filters, order, library, areas, area, byPath, fileNodes, words]);

  return {
    parts,
    hits: raw.hits,
    files: fileHits.hits.length + named.filter((h) => !h.ref.path || !fileHits.hits.some((f) => onDisk(f.folder, f.rel) === onDisk(getState().vault?.path ?? '', h.ref.path!))).length,
    metaOf,
    typeOf,
    leftOut: library ? 0 : raw.hits.filter((h) => quietPath(h.path)).length,
    words,
    ...(meant ? { meant } : {}),
    busy: busy || fileHits.busy || pictures.busy || raw.q !== q,
    wrong,
  };
}

/** The words looked for last time, for a sheet opened with none. */
export const lastWords = (): Promise<string> => window.nv.state.load<{ query?: string }>('search').then((s) => s?.query ?? '', () => '');

export const canAnswer = (): boolean => getState().settings?.ai.ready !== false;
