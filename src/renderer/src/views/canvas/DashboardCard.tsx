import { PackWorkflow } from './PackWorkflow';
import { dashboardActionChoices, dashboardActionNames, metricChoices } from '../../../../shared/dashboard';
import { useState } from 'react';
import { moneyWords, monthWords } from '../../../../shared/finance';
import { moduleInfo, moduleOn, partOn } from '../../../../shared/life-modules';
import { isPrivatePath } from '../../../../shared/private';
import { errorMessage } from '../../lib/errors';
import { openPackActions } from '../../state/chat';
import { openPath, openSettings } from '../../state/actions';
import { openModal } from '../../state/modals';
import { openModule, useModules } from '../../state/modules';
import { useFinance } from '../../state/recordModules';
import { useApp } from '../../state/store';

// An imported canvas can name a pack, never a tool to execute. These summaries are read-only.
const summaries: Record<string, string> = {
  health: 'health_appointments', family: 'family_week_ahead', finance: 'finance_bills_due', documents: 'document_expiring',
  house: 'home_maintenance_due', vehicles: 'vehicle_due', career: 'career_application_list', travel: 'travel_trip_list',
  meetings: 'meeting_list', weekly: 'weekly_update_get', sites: 'site_list', vendors: 'vendor_list', business: 'business_support_open',
  systems: 'system_map', goals: 'goal_list', lists: 'list_overview', publications: 'publication_list',
};

function PackCard({ pack, root, metric, actions, canvas, card }: { pack: string; root: string; metric?: string; actions?: unknown; canvas: string; card: string }) {
  const [words, setWords] = useState('');
  const [busy, setBusy] = useState(false);
  const info = moduleInfo(pack);
  const canEdit = useApp((state) => state.canEdit);
  if (!info) return null;
  const insight = metricChoices(pack).find(t=>t.name===metric);
  const choices = dashboardActionChoices(pack);
  const pinned = dashboardActionNames(pack, actions);
  async function refresh() {
    setBusy(true);
    try { setWords((await window.nv.ai.packAction(root, insight?.name ?? summaries[pack], {})).text); }
    catch (e) { setWords(errorMessage(e)); }
    finally { setBusy(false); }
  }
  const workflow = pack==='vendors' || pack==='weekly' || pack==='publications';
  const summary = <><button type="button" className="button small" disabled={busy} onClick={() => void refresh()}>{busy ? 'Reading…' : words ? 'Refresh summary' : 'Read summary'}</button>
    <p className="dashboard-result" role="status">{words}</p></>;
  return <>{(pinned.length > 0 || (canEdit && choices.length > 0)) && (
    <div className="dashboard-pinned-actions" role="group" aria-label={`Pinned actions for ${info.name}`}>
      {pinned.map((name) => <button type="button" key={name} className="btn" onClick={() => openModal({ kind: 'dashboard-action', request: { kind: 'run', pack, name } })}>
        {choices.find((tool) => tool.name === name)?.title}
      </button>)}
      {canEdit && choices.length > 0 && <button type="button" className="text-button" onClick={() => openModal({ kind: 'dashboard-action', request: { kind: 'edit', canvas, card } })}>
        {pinned.length ? 'Edit pinned actions' : 'Pin actions'}
      </button>}
    </div>
  )}
    {workflow ? <PackWorkflow pack={pack}/> : <p>{insight?.title || info.words}</p>}
    {workflow ? <details className="dash-insight"><summary>{insight?.title || 'Pack summary'}</summary>{summary}</details> : summary}
    <div className="pack-workflow-links"><button className="text-button" onClick={() => openModule(pack, undefined, 'tab')}>Open {info.name}</button><button className="text-button" onClick={()=>openPackActions(info.id)}>Pack actions</button></div></>;
}

function Budgets() {
  const { data, error } = useFinance();
  if (!data || error) return <p>{error || 'Reading budgets…'}</p>;
  const months = data.months.slice(-6);
  const peak = Math.max(1,...months.map(m=>Math.abs(m.total)));
  return <>
    {months.length>1 && <figure className="dash-spending"><figcaption>Monthly spending · {data.currency}</figcaption><ol>{months.map(m=><li key={m.month}>
      <small>{monthWords(m.month)}</small><meter aria-label={monthWords(m.month)+' spending magnitude'} min={0} max={peak} value={Math.abs(m.total)}/><strong>{moneyWords(m.total,data.currency)}</strong>
    </li>)}</ol></figure>}
    <p className="dashboard-period">{monthWords(data.thisMonth)} · {data.currency}</p>
    {data.budgets.map(b => <section className="dashboard-budget" key={b.path}>
      <button type="button" className="text-button" aria-label={`Spending in ${b.category}`} onClick={() => openModule('finance', `spending:${encodeURIComponent(b.category)}`, 'tab')}>{b.category}</button>
      <p><strong>{moneyWords(b.spent, data.currency)}</strong> spent</p>
      {b.monthly !== null && b.monthly > 0 && <progress aria-label={b.category + ' budget used'} value={Math.max(0, Math.min(b.spent, b.monthly))} max={b.monthly} />}
      <small>{b.monthly === null ? 'No limit set' : moneyWords(b.monthly, data.currency) + ' monthly limit'}{b.left !== null && b.left < 0 && ' · ' + moneyWords(-b.left, data.currency) + ' over budget'}</small>
    </section>)}
    {!data.budgets.length && <p>No budgets recorded yet.</p>}
    <button type="button" className="text-button" onClick={() => openModule('finance', 'budgets', 'tab')}>Manage budgets</button>
  </>;

}

function Collection({ kind, value }: { kind: string; value: string }) {
  const notes = useApp(s => s.notes);
  const matches = notes.filter(n => !isPrivatePath(n.path) && (kind === 'tag' ? n.tags.includes(value) : n.path.startsWith(value + '/'))).sort((a,b) => b.mtime-a.mtime);
  return <><p>{matches.length} notes · Recent changes</p>{matches.slice(0,10).map(n => <p key={n.path}><button className="text-button" onClick={() => openPath(n.path,{where:'tab'})}>{n.label || n.title}</button></p>)}</>;
}

export function DashboardCard({ source, inDashboard, canvas, card }: { inDashboard?: boolean; canvas: string; card: string; source: { kind: string; value: string; metric?: string; actions?: unknown } }) {
  const {kind,value} = source;
  const switches = useModules();
  const root = useApp(s => s.vault?.path);
  const budget = kind === 'budget';
  const pack = kind === 'pack' || budget;
  const info = pack ? moduleInfo(budget ? 'finance' : value) : undefined;
  const enabled = info && (budget ? partOn(switches,'finance','spending') : moduleOn(switches,info.id));
  let contents;
  if (!pack) contents = <Collection kind={kind} value={value} />;
  else if (!enabled) {
    const title = budget && moduleOn(switches, 'finance') ? 'Spending and budgets' : info?.name;
    contents = <>
      <p>{title ? `${title} is switched off.` : 'This pack is unavailable.'}</p>
      {info && <button type="button" className="text-button" onClick={() => openSettings('packs', 'tab', info.name)}>Open {info.name} settings</button>}
    </>;
  } else if (budget) contents = <Budgets key={root} />;
  else if (root && Object.hasOwn(summaries, value)) contents = <PackCard key={root + value + (source.metric || '')} pack={value} root={root} metric={source.metric} actions={source.actions} canvas={canvas} card={card} />;
  return <article className="dashboard-source" data-source={value}>
    {!inDashboard && <h3>{budget ? 'Budgets' : info?.name || value}</h3>}
    <div onPointerDown={e => { if ((e.target as HTMLElement).closest('button')) e.stopPropagation(); }} onDoubleClick={e => e.stopPropagation()}>
      {contents}
    </div></article>;
}
