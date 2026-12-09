import { useEffect, useMemo, useState } from 'react';
import { dashboardSections, layouts, type DashboardLayout } from '../../../shared/dashboard';
import { formatDate } from '../../../shared/dates';
import { readBoardText } from '../../../shared/project-canvas';
import type { ListedFile } from '../../../shared/types';
import { plural } from '../../../shared/words';
import { DashboardMap } from '../components/DashboardMap';
import { PageHead } from '../components/PageHead';
import { Icon } from '../components/Icon';
import { showRowMenu } from '../components/rowMenus';
import { fileMenu } from '../state/menus';
import { openPath, titleOf, whereOf } from '../state/actions';
import { buildDashboard, dashboardSources, type Source } from '../state/dashboardBuilder';
import { isFinished } from '../../../shared/finished';
import { isoOf } from '../../../shared/finance';
import { docs } from '../state/docs';
import { loadFiles, showError, useApp, usePrefs } from '../state/store';

function RecentDashboard({ file }: { file: ListedFile }) {
  const [preview, setPreview] = useState<ReturnType<typeof readBoardText> | null>();
  const { dateFormat } = usePrefs();
  const path = file.rel;
  useEffect(() => {
    let active = true;
    let close = () => {};
    void docs.acquire(path).then((text) => {
      if (!active) {
        docs.release(path);
        return;
      }
      setPreview(readBoardText(text));
      const stop = docs.subscribe(path, (next) => setPreview(readBoardText(next)));
      close = () => { stop(); docs.release(path); };
    }).catch(() => {
      if (active) setPreview(null);
    });
    return () => { active = false; close(); };
  }, [path]);
  const board = preview && !preview.damaged ? preview.board : undefined;
  const sections = board ? dashboardSections(board) : [];
  const layout = board?.dashboardLayout as DashboardLayout | undefined;
  const modified = new Date(file.mtime);
  return (
    <article className="dashboard-recent" onContextMenu={(e) => showRowMenu(e, fileMenu(path))}>
      <div className="dashboard-recent-content">
        <p className="dashboard-recent-label">Recently updated</p>
        <h2>{titleOf(path)}</h2>
        <p>{[layout && Object.hasOwn(layouts, layout) ? layouts[layout] : undefined, sections.length > 0 ? plural(sections.length, 'source') : undefined, formatDate(dateFormat, modified)].filter(Boolean).join(' · ')}</p>
        {sections.length > 0 && (
          <ul aria-label="Sources">
            {sections.map(({ id, cards: [card] }) => {
              const words = String(card.dashboardGroupTitle || card.dashboardTitle || card.label || (card.file && titleOf(card.file)) || 'Canvas card');
              // A source that is a note opens it (audit #32, polish 2); Ctrl or Cmd opens it in a new tab.
              return (
                <li key={id}>
                  {card.file ? (
                    <button type="button" className="ln-link" title={`Open ${titleOf(card.file)}`} onClick={(e) => openPath(card.file!, { where: whereOf(e) })} onContextMenu={(e) => (e.stopPropagation(), showRowMenu(e, fileMenu(card.file!)))}>
                      {words}
                    </button>
                  ) : (
                    words
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <button type="button" className="btn" onClick={(e) => openPath(path, { where: whereOf(e), reuse: true })}>Open dashboard <Icon name="forward" size={16} /></button>
      </div>
      <div className="dashboard-recent-preview">
        {board?.nodes.length ? <DashboardMap board={board} /> : (
          <p role="status">{preview === undefined ? 'Loading layout…' : board ? 'This dashboard has no cards yet.' : 'Layout preview unavailable.'}</p>
        )}
      </div>
    </article>
  );
}

/** Ready-made dashboards (3.1, 9 Dec 2026): the empty page offers a few built from this vault's own projects, packs,
 *  folders and tags, each one click from the studio with its sources already chosen. */
interface Offer { id: string; title: string; words: string; icon: 'warning' | 'briefcase' | 'calendar' | 'folder' | 'tag' | 'views'; tone: string; sources: Source[] }

function readyMade(byPath: Map<string, { props?: Record<string, unknown> }>): Offer[] {
  const all = dashboardSources();
  const projects = all.filter((s) => s.kind === 'project');
  const props = (s: Source) => byPath.get(s.value)?.props ?? {};
  const open = projects.filter((s) => !isFinished(String(props(s).status ?? '')));
  const shaky = open.filter((s) => /risk|off/i.test(String(props(s).health ?? '')) || (typeof props(s).due === 'string' && String(props(s).due) < isoOf(new Date())));
  const packs = all.filter((s) => s.kind === 'pack');
  const budget = all.find((s) => s.kind === 'budget');
  const folders = all.filter((s) => s.kind === 'folder' && !s.value.includes('/') && !/templates|archive|assets/i.test(s.value));
  const tags = all.filter((s) => s.kind === 'tag');
  const offers: Offer[] = [];
  if (shaky.length) offers.push({ id: 'attention', title: 'Projects that need you', words: 'The late and at-risk projects side by side: status, next steps, dates and risks.', icon: 'warning', tone: 'late', sources: shaky.slice(0, 4) });
  const lead = shaky[0] ?? open[0];
  if (lead) offers.push({ id: 'project', title: `${lead.label}, whole`, words: 'One project on one page: where it stands, what is next, the dates and the risks.', icon: 'briefcase', tone: 'due', sources: [lead] });
  if (packs.length) offers.push({ id: 'packs', title: 'Your week at a glance', words: `Each pack you use, as an overview: ${packs.slice(0, 3).map((x) => x.label).join(', ')}.`, icon: 'calendar', tone: 'meet', sources: packs.slice(0, 4) });
  if (budget) offers.push({ id: 'money', title: 'Money this month', words: 'Spending against each budget, beside the projects that cost something.', icon: 'views', tone: 'ok', sources: [budget, ...open.slice(0, 2)] });
  if (folders.length) offers.push({ id: 'folders', title: 'What changed lately', words: `The newest notes in ${folders.slice(0, 3).map((x) => x.label).join(', ')}.`, icon: 'folder', tone: 'note', sources: folders.slice(0, 3) });
  if (tags.length) offers.push({ id: 'tags', title: 'Tag watch', words: `Recently changed notes tagged ${tags.slice(0, 3).map((x) => x.label).join(', ')}.`, icon: 'tag', tone: 'wait', sources: tags.slice(0, 3) });
  return offers.slice(0, 6);
}

function ReadyMade() {
  const byPath = useApp((s) => s.byPath);
  const revision = useApp((s) => s.revision);
  const canEdit = useApp((s) => s.canEdit);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const offers = useMemo(() => readyMade(byPath as Map<string, { props?: Record<string, unknown> }>), [byPath, revision]);
  return (
    <section className="dash-ready" aria-labelledby="dash-ready-h">
      <div className="dash-ready-head">
        <h2 id="dash-ready-h">Start from one of these</h2>
        <p>Made from your own projects, packs and notes. Choose one, change what it shows, then save it.</p>
      </div>
      <div className="dash-ready-grid">
        {offers.map((o) => (
          <button key={o.id} type="button" className={`dash-offer tone-${o.tone}`} disabled={!canEdit} onClick={() => buildDashboard(o.sources.map((x) => `${x.kind}:${x.value}`).join('\n'))}>
            <span className="dash-offer-icon" aria-hidden="true"><Icon name={o.icon} size={20} /></span>
            <span className="dash-offer-title">{o.title}</span>
            <span className="dash-offer-words">{o.words}</span>
            <span className="dash-offer-sources">
              {o.sources.map((x) => {
                // Two sources with one name (a project and its status note): what the file's own name adds tells them apart,
                // else its folder (polish 2).
                const twin = o.sources.filter((y) => y.label === x.label).length > 1;
                const base = (x.value.split('/').pop() ?? '').replace(/\.md$/i, '');
                const extra = base.startsWith(x.label) ? base.slice(x.label.length).replace(/^[\s—–:·-]+/, '') : base;
                const where = !twin ? '' : extra || (o.sources.some((y) => y !== x && y.label === x.label && y.value.split('/').slice(0, -1).join('/') === x.value.split('/').slice(0, -1).join('/')) ? '' : x.value.split('/').slice(-2, -1)[0]);
                return <span key={x.kind + x.value} className="dash-offer-chip" title={x.value}>{x.label}{where && <span className="dash-offer-chip-where"> · {where}</span>}</span>;
              })}
            </span>
            <span className="dash-offer-go">Make this dashboard <Icon name="forward" size={14} /></span>
          </button>
        ))}
        <button type="button" className="dash-offer is-own" disabled={!canEdit} onClick={() => buildDashboard()}>
          <span className="dash-offer-icon" aria-hidden="true"><Icon name="plus" size={20} /></span>
          <span className="dash-offer-title">Your own</span>
          <span className="dash-offer-words">Pick any project, budget, pack, folder or tag and lay them out your way.</span>
          <span className="dash-offer-go">Build a dashboard <Icon name="forward" size={14} /></span>
        </button>
      </div>
    </section>
  );
}

export default function DashboardsPage() {
  const files = useApp((s) => s.files);
  const root = useApp((s) => s.vault?.path);
  const canEdit = useApp((s) => s.canEdit);
  const { dateFormat } = usePrefs();
  const [query, setQuery] = useState('');
  useEffect(() => { if (root) void loadFiles().catch(showError); }, [root]);
  const saved = files.filter((file) => /^Dashboards\/.*\.canvas$/i.test(file.rel)).sort((a, b) => b.mtime - a.mtime || a.rel.localeCompare(b.rel));
  const search = query.trim().toLowerCase();
  const recent = !search ? saved[0] : undefined;
  const matches = saved.filter((file) => file !== recent && titleOf(file.rel).toLowerCase().includes(search));
  return (
    <div className="nv-page-scroll dashboard-reader">
      <div className="nv-page full dashboard-workspace dashboard-library-page">
        <PageHead icon="views" title="Dashboards" count={saved.length} className="dashboard-heading" lead="Bring live projects, budgets and notes together."
          actions={canEdit && <button type="button" className="btn pri" onClick={() => buildDashboard()}><Icon name="plus" size={16} /> Build a dashboard</button>} />
        {saved.length === 0 ? (
          <>
            <section className="dashboard-blank">
              <Icon name="canvas" size={32} />
              <h2>No saved dashboards yet</h2>
              <p>A dashboard puts live projects, budgets and notes on one page, and keeps them up to date as they change.</p>
            </section>
            <ReadyMade />
          </>
        ) : (
          <>
            <input type="search" className="input dashboard-library-search" aria-label="Find a dashboard" placeholder="Find a dashboard" value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
            {recent && <RecentDashboard key={recent.rel} file={recent} />}
            {matches.length > 0 && (
              <section className="dashboard-library-collection">
                <h2>{recent ? 'Other dashboards' : 'Search results'}</h2>
                <ul className="dashboard-library">
                  {matches.map((file) => <li key={file.rel}>
                    <button type="button" className="dashboard-entry" onClick={(e) => openPath(file.rel, { where: whereOf(e), reuse: true })}>
                      <Icon name="views" size={20} /><span><strong>{titleOf(file.rel)}</strong><small>{formatDate(dateFormat, new Date(file.mtime))}</small></span><Icon name="forward" size={16} />
                    </button>
                  </li>)}
                </ul>
              </section>
            )}
            {!recent && matches.length === 0 && <p role="status">No dashboard matches your search.</p>}
          </>
        )}
      </div>
    </div>
  );
}
