// Dashboards: the ones you keep and the ways to start another, each a small live picture of its own page. As a list, the
// first figures of each are said on its line instead.

import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { buildTemplateDashboard, DASH_TEMPLATES, templateNeedsSummary } from '../../../../shared/dash-templates';
import { friendlyDate } from '../../../../shared/dash-query';
import { createWidgetBoard, EMPTY_DASH_FILTERS, readDashboardV2, type DashboardV2 } from '../../../../shared/dash-widgets';
import { isFinished } from '../../../../shared/finished';
import { isProjectProps } from '../../../../shared/project-file';
import { isViewPath, viewName } from '../../../../shared/views';
import { openMenu, type MenuItem } from '../../components/Menu';
import { pick } from '../../components/Pickers';
import { prompt } from '../../components/Dialogs';
import { fuzzyFilter } from '../../lib/fuzzy';
import * as A from '../../state/actions';
import { dashboardSources } from '../../state/dashboardBuilder';
import { dashPrefsRemoved, dashPrefsRenamed, isDashboardPinned, setStartDashboard, togglePinDashboard, useDashPrefs, useDashSnapshot } from '../../state/dashState';
import { fileMenu } from '../../state/menus';
import { getState, loadFiles, showError, toast, useApp } from '../../state/store';
import type { SheetProps } from '../sheet';
import { Ways } from '../kit/figures';
import { Btn, Find, Keys, None, Part, Row, Rows, SheetPage, Tool } from '../kit/parts';
import { about, page, start } from './dashboard/make';
import { sayPieces } from './dashboard/Piece';
import { readReport, savedDashboards } from './dashboard/saved';
import { Small } from './dashboard/Small';
import { many } from './today/say';
import { keep, kept } from './view/book';
import { walkCards } from './view/walk';

/** What a dashboard can be about, the likeliest first. */
const KINDS = ['project', 'view', 'folder', 'tag', 'pack', 'budget', 'file'];
const SAID: Record<string, string> = { project: 'Project', folder: 'Folder', tag: 'Tag' };
async function pickAbout(): Promise<void> {
  const all = [
    ...dashboardSources().filter((s) => !isViewPath(s.value)).map((s) => ({ kind: s.kind as string, id: `${s.kind}:${s.value}`, label: s.label, detail: SAID[s.kind] ?? s.detail })),
    ...getState().files.filter((f) => isViewPath(f.rel)).map((f) => ({ kind: 'view', id: `file:${f.rel}`, label: viewName(f.rel), detail: 'Saved view' })),
  ].toSorted((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind));
  const id = await pick({ placeholder: 'What is it about?', items: (q) => fuzzyFilter(all, q, (s) => `${s.label} ${s.detail}`) });
  if (!id) return;
  const { name, board } = about(id);
  await start(name, board);
}

type Way = 'pictures' | 'list';
const WAYS = [{ id: 'pictures', label: 'Pictures', icon: 'grid' }, { id: 'list', label: 'List', icon: 'list' }] as const;
interface One {
  id: string;
  name: string;
  say?: string;
  facts?: string;
  aside?: string;
  /** Its page, small. */
  front: ReactNode;
  onOpen(e: React.MouseEvent): void;
  menu?(): MenuItem[];
}

function Card({ name, say, facts, front, onOpen, menu }: One) {
  return (
    <li className="lb-card" onContextMenu={menu && ((e) => (e.preventDefault(), openMenu(e, menu())))}>
      <div className="lb-front" aria-hidden="true">{front}</div>
      <button type="button" className="lb-open" onClick={onOpen} onAuxClick={(e) => e.button === 1 && onOpen(e)}>{name}</button>
      {menu && <Tool icon="more" name={`More for ${name}`} onClick={(e) => openMenu(e.currentTarget, menu())} />}
      {say && <p>{say}</p>}
      {facts && <small>{facts}</small>}
    </li>
  );
}
function All({ name, of, way }: { name: string; of: One[]; way: Way }) {
  if (way === 'pictures') return <ul className="rc-dashes" aria-label={name} onKeyDown={walkCards}>{of.map((x) => <Card key={x.id} {...x} />)}</ul>;
  return <Rows name={name}>{of.map((x) => <Row key={x.id} name={x.name} say={x.say} facts={x.facts} aside={x.aside} onOpen={x.onOpen} menu={x.menu} />)}</Rows>;
}

export function DashboardsSheet({ tab }: SheetProps) {
  const files = useApp((s) => s.files);
  const notes = useApp((s) => s.notes);
  const folders = useApp((s) => s.folders);
  const canEdit = useApp((s) => s.canEdit);
  const prefs = useDashPrefs();
  const [query, setQuery] = useState('');
  const [way, setWay] = useState<Way>(() => kept('nv-dashboards', 'pictures'));
  const [read, setRead] = useState<ReadonlyMap<string, DashboardV2 | null>>(new Map());
  const saved = useMemo(() => savedDashboards(files), [files, prefs]); // eslint-disable-line react-hooks/exhaustive-deps
  const { snapshot, cache, loading } = useDashSnapshot(useMemo(() => [...read.values()].flatMap((v) => v?.widgets.flatMap((w) => w.data?.viewPath ?? []) ?? []), [read]));
  // Opening the page looks at the folder again: another program may have added one.
  useEffect(() => void loadFiles().catch(showError), []);
  useEffect(() => {
    let on = true;
    void Promise.all(saved.map(async (f) => [f.rel, await readReport(f.rel)] as const)).then((all) => on && setRead(new Map(all)));
    return () => void (on = false);
  }, [saved]);
  const ready = useMemo(() => {
    const has = { notes, folders, tags: [...new Set(notes.flatMap((n) => n.tags))] };
    return DASH_TEMPLATES.map((t) => {
      const v2 = buildTemplateDashboard(t.id, has);
      return { ...t, v2, needs: templateNeedsSummary(t.id, v2) };
    });
  }, [notes, folders]);
  // What one about a single thing looks like, with the project you were last in.
  const about1 = useMemo(() => {
    const one = notes.filter((n) => isProjectProps(n.props) && !isFinished(String(n.props?.status ?? ''))).toSorted((a, b) => (b.mtime ?? 0) - (a.mtime ?? 0))[0];
    const { name, board } = about(one ? `project:${one.path}` : '');
    return { name, v2: readDashboardV2(board) };
  }, [notes]);
  const small = (v2: DashboardV2 | null, from: string) => v2 && !loading && <Small v2={v2} from={from} snapshot={snapshot} cache={cache} />;

  const shown = query.trim() ? fuzzyFilter(saved, query, (f) => A.titleOf(f.rel)) : saved;
  const menu = (path: string): MenuItem[] => {
    const name = A.titleOf(path);
    return [
      { label: isDashboardPinned(path) ? 'Unpin it' : 'Pin it', icon: 'pin', run: () => void togglePinDashboard(path) },
      { label: 'Open the app on this page', checked: prefs.startPage === path, run: () => setStartDashboard(prefs.startPage === path ? null : path) },
      { separator: true },
      {
        label: 'Rename', icon: 'pencil', disabled: !canEdit, run: async () => {
          const next = (await prompt('Rename dashboard', { value: name, ok: 'Rename' }))?.trim();
          const moved = next && next !== name ? await A.renamePath(path, next) : null;
          if (moved) dashPrefsRenamed(path, moved);
        },
      },
      {
        label: 'Make a copy', icon: 'copy', disabled: !canEdit, run: async () => {
          try {
            const copy = await window.nv.files.duplicate(path);
            await loadFiles();
            toast(`Copied “${name}”.`, { label: 'Open', run: () => A.openPath(copy, { where: 'tab', reuse: true }) });
          } catch (err) {
            showError(err);
          }
        },
      },
      { separator: true },
      // Renaming, copying and deleting are the page's own: a pin and the first page go with it.
      ...fileMenu(path).filter((x) => !('label' in x && ['Rename', 'Make a copy', 'Delete'].includes(x.label))),
      { separator: true },
      { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: async () => void ((await A.trashPath(path)) && dashPrefsRemoved(path)) },
    ];
  };
  const first = saved.find((f) => f.rel === prefs.startPage);
  const ways = <Ways<Way> of={WAYS} value={way} onChange={(next) => (setWay(next), keep('nv-dashboards', next))} />;
  const mine = shown.map((f): One => {
    const v2 = read.get(f.rel);
    const says = v2 ? (v2.widgets.length ? loading ? '\u00a0' : sayPieces(v2.widgets, snapshot, cache, v2.filters ?? EMPTY_DASH_FILTERS) : 'Nothing on it yet') : v2 === null ? 'The older kind, cards on a canvas' : undefined;
    const drawn = !!v2?.widgets.length;
    const marks = [prefs.startPage === f.rel && 'Start page', isDashboardPinned(f.rel) && (prefs.startPage === f.rel ? 'pinned' : 'Pinned')].filter((x): x is string => !!x);
    return {
      id: f.rel,
      name: A.titleOf(f.rel),
      // Its picture says its figures already.
      ...(way === 'list' ? { say: says, facts: marks.join(', ') || undefined, aside: friendlyDate(f.mtime) } : { facts: [...marks, `${marks.length ? 'changed' : 'Changed'} ${friendlyDate(f.mtime)}`].join(', ') }),
      front: drawn ? small(v2, f.rel) : <p className="d-said">{says}</p>,
      onOpen: (e) => A.openPath(f.rel, { where: A.whereOf(e), reuse: true }),
      menu: () => menu(f.rel),
    };
  });
  const toStart: One[] = [
    { id: 'about', name: 'About one thing', say: way === 'list' ? 'A project, a folder, a tag or a saved view, laid out for you.' : `A project, a folder, a tag or a saved view, laid out for you. This is ${about1.name}.`, front: small(about1.v2, ''), onOpen: () => void pickAbout() },
    ...ready.map((t) => ({ id: t.id, name: t.name, say: t.description, facts: t.needs ?? undefined, front: small(t.v2, ''), onOpen: () => void start(t.name, createWidgetBoard(t.v2)) })),
  ];

  return (
    <SheetPage
      tab={tab}
      room="wide"
      title="Dashboards"
      lede={saved.length ? `${many(saved.length, true)} kept.${first ? ` The app opens on ${A.titleOf(first.rel)}.` : ''}` : 'A page of figures, charts and lists that keeps itself up to date.'}
      acts={canEdit && <Btn kind="main" onClick={() => void start('Untitled dashboard', createWidgetBoard(page([])))}>New dashboard</Btn>}
    >
      <div className="rc">
        {saved.length > 0 && (
          <Part name="Yours" count={saved.length} acts={<>{saved.length > 6 && <Find value={query} onChange={setQuery} placeholder="Find a dashboard" />}{ways}</>}>
            {shown.length ? <All name="Yours" way={way} of={mine} /> : <None title={`None is called “${query}”`} act={<Btn onClick={() => setQuery('')}>Show them all</Btn>} />}
          </Part>
        )}
        {canEdit && <Part name={saved.length ? 'Start another' : 'Start with one of these'} acts={!saved.length && ways}><All name="Ready made" way={way} of={toStart} /></Part>}
        <Keys of={way === 'pictures' ? [['↑ ↓ ← →', 'move'], ['Enter', 'open'], ['Right click', 'everything else']] : [['↑ ↓', 'move'], ['Enter', 'open'], ['Right click', 'everything else']]} />
      </div>
    </SheetPage>
  );
}
