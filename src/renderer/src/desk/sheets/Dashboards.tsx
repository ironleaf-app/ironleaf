// Dashboards: the ones you keep, each with its first figures said on its line, and the ways to start another.

import { useEffect, useMemo, useState } from 'react';
import { buildTemplateDashboard, DASH_TEMPLATES, templateNeedsSummary } from '../../../../shared/dash-templates';
import { friendlyDate } from '../../../../shared/dash-query';
import { createWidgetBoard, EMPTY_DASH_FILTERS, type DashboardV2 } from '../../../../shared/dash-widgets';
import { isViewPath, viewName } from '../../../../shared/views';
import type { MenuItem } from '../../components/Menu';
import { pick } from '../../components/Pickers';
import { prompt } from '../../components/Dialogs';
import { fuzzyFilter } from '../../lib/fuzzy';
import * as A from '../../state/actions';
import { dashboardSources } from '../../state/dashboardBuilder';
import { dashPrefsRemoved, dashPrefsRenamed, isDashboardPinned, setStartDashboard, togglePinDashboard, useDashPrefs, useDashSnapshot } from '../../state/dashState';
import { fileMenu } from '../../state/menus';
import { getState, loadFiles, showError, toast, useApp } from '../../state/store';
import type { SheetProps } from '../sheet';
import { Btn, Find, None, Part, Row, Rows, SheetPage } from '../kit/parts';
import { about, page, start } from './dashboard/make';
import { sayPieces } from './dashboard/Piece';
import { readReport, savedDashboards } from './dashboard/saved';
import { many } from './today/say';

/** A project, a folder, a tag, a pack, a file or a saved view: what a dashboard can be about. */
async function pickAbout(): Promise<void> {
  const all = [
    ...dashboardSources().filter((s) => !isViewPath(s.value)).map((s) => ({ id: `${s.kind}:${s.value}`, label: s.label, detail: s.detail })),
    ...getState().files.filter((f) => isViewPath(f.rel)).map((f) => ({ id: `file:${f.rel}`, label: viewName(f.rel), detail: 'Saved view' })),
  ];
  const id = await pick({ placeholder: 'What is it about?', items: (q) => fuzzyFilter(all, q, (s) => `${s.label} ${s.detail}`) });
  if (!id) return;
  const { name, board } = about(id);
  await start(name, board);
}

export function DashboardsSheet({ tab }: SheetProps) {
  const files = useApp((s) => s.files);
  const notes = useApp((s) => s.notes);
  const folders = useApp((s) => s.folders);
  const canEdit = useApp((s) => s.canEdit);
  const prefs = useDashPrefs();
  const [query, setQuery] = useState('');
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
      { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: async () => void ((await A.trashPath(path)) && dashPrefsRemoved(path)) },
      { separator: true },
      ...fileMenu(path),
    ];
  };
  const first = saved.find((f) => f.rel === prefs.startPage);

  return (
    <SheetPage
      tab={tab}
      room={saved.length ? 'wide' : undefined}
      title="Dashboards"
      lede={saved.length ? `${many(saved.length, true)} kept.${first ? ` The app opens on ${A.titleOf(first.rel)}.` : ''}` : 'A page of figures, charts and lists that keeps itself up to date.'}
      acts={canEdit && <Btn kind="main" onClick={() => void start('Untitled dashboard', createWidgetBoard(page([])))}>New dashboard</Btn>}
    >
      <div className="rc rc-both">
        {saved.length > 0 && (
          <Part name="Yours" count={saved.length} acts={saved.length > 6 && <Find value={query} onChange={setQuery} placeholder="Find a dashboard" />}>
            {shown.length ? (
              <Rows name="Yours">
                {shown.map((f) => {
                  const v2 = read.get(f.rel);
                  return (
                    <Row
                      key={f.rel}
                      name={A.titleOf(f.rel)}
                      say={v2 ? (v2.widgets.length ? loading ? '\u00a0' : sayPieces(v2.widgets, snapshot, cache, v2.filters ?? EMPTY_DASH_FILTERS) : 'Nothing on it yet') : v2 === null ? 'The older kind, cards on a canvas' : undefined}
                      facts={[prefs.startPage === f.rel && 'Start page', isDashboardPinned(f.rel) && 'Pinned'].filter(Boolean).join(', ') || undefined}
                      aside={friendlyDate(f.mtime)}
                      onOpen={(e) => A.openPath(f.rel, { where: A.whereOf(e), reuse: true })}
                      menu={() => menu(f.rel)}
                    />
                  );
                })}
              </Rows>
            ) : <None title={`None is called “${query}”`} act={<Btn onClick={() => setQuery('')}>Show them all</Btn>} />}
          </Part>
        )}
        {canEdit && (
          <Part name={saved.length ? 'Start another' : 'Start with one of these'}>
            <Rows name="Ready made">
              <Row name="About one thing" say="A project, a folder, a tag or a saved view, laid out for you." onOpen={() => void pickAbout()} />
              {ready.map((t) => <Row key={t.id} name={t.name} say={t.description} facts={t.needs ?? undefined} onOpen={() => void start(t.name, createWidgetBoard(t.v2))} />)}
            </Rows>
          </Part>
        )}
      </div>
    </SheetPage>
  );
}
