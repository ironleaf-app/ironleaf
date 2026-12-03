import { useWorkflowFilter } from './workflowFilters';
import { weekShort } from '../../../../shared/weekly-updates';
import { useEffect, useState } from 'react';
import { productionStages, type ProductionBoard, type WeekChanges, type QuoteRow } from '../../../../shared/dashboard-workflows';
import { openPath } from '../../state/actions';
import { openModal } from '../../state/modals';
import { getState, useApp } from '../../state/store';
import { errorMessage } from '../../lib/errors';

type Pack = 'vendors' | 'weekly' | 'publications';
type Result = QuoteRow[] | WeekChanges | ProductionBoard;
function Source({ path, label, heading }: { path: string; label: string; heading?: string }) {
  return (
    <button type="button" className="text-button" onClick={() => openPath(path, { where: 'tab', heading })}>
      {label}
    </button>
  );
}
export function PackWorkflow({ pack, edition }: { pack: Pack; edition?: string }) {
  const root = useApp((s) => s.vault?.path);
  const canEdit = useApp((s) => s.canEdit);
  const revision = useApp((s) => s.revision);
  const [week, setWeek] = useWorkflowFilter(JSON.stringify([root, 'week']));
  const [version, refresh] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState<{ key: string; value: Result }>();
  const [editionPath, chooseEdition] = useWorkflowFilter(JSON.stringify([root, 'edition']));
  const [project, chooseProject] = useWorkflowFilter(JSON.stringify([root, 'supplierProject']));
  const selectedWeek = pack === 'weekly' ? week : '';
  const key = JSON.stringify([root, pack, selectedWeek, edition]);
  useEffect(() => {
    if (!root) return;
    let live = true;
    const t = setTimeout(async () => {
      try {
        const value =
          pack === 'vendors'
            ? await window.nv.work.call<QuoteRow[]>('vendors', 'decision-board')
            : pack === 'weekly'
              ? await window.nv.work.call<WeekChanges>('weekly', 'changes', selectedWeek)
              : await window.nv.pub.production(edition);
        if (live) {
          setCurrent({ key, value });
          setError('');
        }
      } catch (e) {
        if (live) {
          setCurrent(undefined);
          setError(errorMessage(e));
        }
      }
    }, 80);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [key, revision, version]);
  async function updateAssignment(args: Record<string, unknown>) {
    if (!root || busy || !getState().canEdit || getState().vault?.path !== root) return;
    setBusy(true);
    try {
      await window.nv.pub.assign(args);
      refresh((v) => v + 1);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const data = current?.key === key ? current.value : undefined;
  const title = pack === 'vendors' ? 'Quote comparison' : pack === 'weekly' ? 'Week over week' : 'Edition production';
  return (
    <section
      className="dash-workflow"
      aria-label={title}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <h3>{title}</h3>
      {error && (
        <p role="alert">
          {error}{' '}
          <button className="text-button" onClick={() => refresh((v) => v + 1)}>
            Try again
          </button>
        </p>
      )}
      {pack === 'weekly' && (
        <label>
          Week containing{' '}
          <input
            aria-label="Week containing"
            type="date"
            value={week || (data as WeekChanges | undefined)?.week || ''}
            onChange={(e) => setWeek(e.target.value)}
          />
        </label>
      )}
      {!data && !error && <p>Reading records…</p>}
      {pack === 'vendors' &&
        data &&
        (() => {
          const quotes = data as QuoteRow[],
            projects = [...new Set(quotes.map((q) => q.project).filter(Boolean))];
          const shown = quotes.filter((q) => !project || q.project === project);
          return (
            <>
              {projects.length > 0 && (
                <label>
                  Project{' '}
                  <select value={project} onChange={(e) => chooseProject(e.target.value)}>
                    <option value="">All projects</option>
                    {projects.map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </label>
              )}
              {shown.length ? (
                <div className="dash-table-scroll" tabIndex={0} aria-label="Compare quotes">
                  <table>
                    <thead>
                      <tr>
                        {['Quote', 'Amount', 'Lead time', 'Terms', 'Decision'].map((h) => (
                          <th key={h} scope="col">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map((q) => (
                        <tr key={q.path}>
                          <th scope="row">
                            <Source path={q.path} label={q.name} />
                            <small>{q.vendor}</small>
                          </th>
                          <td data-label="Amount">
                            {q.amount === null ? 'Not recorded' : q.amount.toLocaleString('en-AU', { maximumFractionDigits: 2 })}{' '}
                            {q.amount !== null && (q.currency || '· currency missing')}
                          </td>
                          <td data-label="Lead time">{q.lead || 'Not recorded'}</td>
                          <td data-label="Terms">{q.terms || 'Not recorded'}</td>
                          <td data-label="Decision">
                            <span className="dash-decision" data-accepted={q.state === 'Accepted'}>
                              {q.state}
                            </span>
                            {canEdit && ['Valid', 'Lapses soon', 'Requested'].includes(q.state) && (
                              <button type="button" className="btn" onClick={() => openModal({ kind: 'dashboard-action', request: { kind: 'run', pack: 'vendors', name: 'quote_accept', args: { quote: q.path } } })}>
                                Accept quote
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p>No quotes recorded for this selection.</p>
              )}
            </>
          );
        })()}
      {pack === 'weekly' &&
        data &&
        (() => {
          const w = data as WeekChanges;
          return (
            <>
              <div className="pack-workflow-links">
                {w.current ? <Source path={w.current} label={weekShort(w.week)} /> : <span>No update this week.</span>}
                {w.previous ? <Source path={w.previous} label="Preceding update" /> : <span>No preceding update.</span>}
              </div>
              {w.streams.map((s) => (
                <section className="dash-stream" key={s.name}>
                  <h4>{s.name}</h4>
                  <p className="dash-flag">
                    {s.before || 'No prior flag'} → {s.now || 'No current flag'}
                  </p>
                  <div className="dash-stream-groups">
                    {(
                      [
                        ['Progress', s.progress],
                        ['Carried blockers', s.carried],
                        ['New blockers', s.blockers],
                        ['Next steps', s.next],
                      ] as const
                    ).map(
                      ([label, lines]) =>
                        lines.length > 0 && (
                          <div key={label}>
                            <strong>{label}</strong>
                            <ul>
                              {lines.map((line, i) => (
                                <li key={i}>{w.current ? <Source path={w.current} heading={s.name} label={line} /> : line}</li>
                              ))}
                            </ul>
                          </div>
                        ),
                    )}
                  </div>
                  {s.project && <Source path={s.project} label="Open project" />}
                </section>
              ))}
            </>
          );
        })()}
      {pack === 'publications' &&
        data &&
        (() => {
          const editions = data as ProductionBoard,
            ed = editions.find((e) => e.path === editionPath) ?? editions[0];
          if (!ed) return <p>No edition to produce yet.</p>;
          return (
            <>
              {!edition && (
                <label>
                  Edition{' '}
                  <select value={ed.path} onChange={(e) => chooseEdition(e.target.value)}>
                    {editions.map((e) => (
                      <option key={e.path} value={e.path}>
                        {e.title}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="dash-stage-grid">
                {productionStages.map((stage) => (
                  <section key={stage}>
                    <h4>
                      {stage} <span>{ed.pieces.filter((p) => p.stage === stage).length}</span>
                    </h4>
                    {ed.pieces
                      .filter((p) => p.stage === stage)
                      .map((p) => (
                        <article key={p.id}>
                          <Source path={ed.path} heading={p.headline} label={p.headline} />
                          <small>{[p.section, p.owner, p.deadline].filter(Boolean).join(' · ')}</small>
                          {canEdit && (
                            <details className="dash-assignment">
                              <summary>Edit assignment</summary>
                              <form
                                key={JSON.stringify(p)}
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  const form = new FormData(e.currentTarget);
                                  void updateAssignment({
                                    edition: ed.path,
                                    piece: p.id,
                                    stage: form.get('stage'),
                                    owner: form.get('owner'),
                                    deadline: form.get('deadline'),
                                  });
                                }}
                              >
                                <fieldset disabled={!canEdit || busy}>
                                  <label>
                                    Stage{' '}
                                    <select name="stage" defaultValue={p.stage}>
                                      {productionStages.map((v) => (
                                        <option key={v}>{v}</option>
                                      ))}
                                    </select>
                                  </label>
                                  <label>
                                    Owner <input name="owner" defaultValue={p.owner} />
                                  </label>
                                  <label>
                                    Deadline <input type="date" name="deadline" defaultValue={p.deadline} />
                                  </label>
                                  {canEdit && <button className="btn">Save assignment</button>}
                                </fieldset>
                              </form>
                            </details>
                          )}
                        </article>
                      ))}
                  </section>
                ))}
              </div>
            </>
          );
        })()}
    </section>
  );
}
