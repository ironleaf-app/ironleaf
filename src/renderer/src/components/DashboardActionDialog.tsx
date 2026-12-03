import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react';
import { dashboardActionChoices, dashboardActionNames, packSource, setDashboardActions } from '../../../shared/dashboard';
import { moduleInfo } from '../../../shared/life-modules';
import { readBoardText } from '../../../shared/project-canvas';
import { errorMessage } from '../lib/errors';
import { openPath } from '../state/actions';
import { docs } from '../state/docs';
import { offerDashboardUndo } from '../state/dashboardBuilder';
import type { DashboardActionRequest } from '../state/modals';
import { getState, useApp } from '../state/store';
import '../styles/search-ask-87.css';

const PackActions = lazy(() => import('../panels/PackActions'));

export function DashboardActionDialog({ request, onClose }: { request: DashboardActionRequest; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const rootNow = useApp((state) => state.vault?.path);
  const canEdit = useApp((state) => state.canEdit);
  const [root] = useState(rootNow);
  const [source] = useState(() => {
    if (request.kind !== 'edit') return;
    const initial = docs.text(request.canvas);
    if (initial === undefined) return;
    const { board, damaged } = readBoardText(initial);
    if (!damaged) return packSource(board.nodes.find((node) => node.id === request.card));
  });
  const pack = request.kind === 'run' ? request.pack : String(source?.value ?? '');
  const choices = dashboardActionChoices(pack);
  const action = request.kind === 'run' ? choices.find((tool) => tool.name === request.name) : undefined;
  const [original] = useState(() => dashboardActionNames(pack, source && 'actions' in source ? source.actions : undefined));
  const [selected, setSelected] = useState(original);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const changed = original.join() !== selected.join();
  const packName = moduleInfo(pack)?.name;

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    if (root !== rootNow) {
      dialog.current?.close();
      onClose();
    }
  }, [root, rootNow, onClose]);

  function close() {
    dialog.current?.close();
    onClose();
  }

  async function save() {
    if (!root || request.kind !== 'edit' || !changed || busy || !getState().canEdit || getState().vault?.path !== root) return;
    setBusy(true);
    setError('');
    try {
      const before = await docs.readThrough(request.canvas);
      if (getState().vault?.path !== root) return;
      const { board, damaged } = readBoardText(before);
      const latest = packSource(board.nodes.find((node) => node.id === request.card));
      const pins = dashboardActionNames(pack, latest && 'actions' in latest ? latest.actions : undefined);
      if (damaged || !latest || latest.value !== pack || pins.join() !== original.join()) {
        throw new Error('This card changed while you were editing. Close and reopen its pinned actions.');
      }
      const after = JSON.stringify(setDashboardActions(board, request.card, selected), null, 2);
      const result = await docs.writeThrough(request.canvas, after, 'dashboard-actions');
      if (result?.ok === false) throw new Error('The dashboard changed while you were saving.');
      close();
      offerDashboardUndo(request.canvas, root, before, after, 'Pinned actions saved.', 'Pinned actions restored.');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} className="dash-studio dashboard-action-dialog" aria-labelledby={id} onCancel={(e) => {
      e.preventDefault();
      if (!busy) close();
    }}>
      <header>
        <div><h2 id={id}>{action?.title ?? 'Pinned actions'}</h2>{packName && <p>{packName}</p>}</div>
        <button type="button" className="btn" disabled={busy} onClick={close}>Close</button>
      </header>
      {request.kind === 'edit' ? (
        <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <fieldset disabled={busy || !canEdit}>
            <legend>Show on this card</legend>
            <DashboardActionOptions pack={pack} selected={selected} onChange={setSelected} />
          </fieldset>
          {error && <p role="alert">{error}</p>}
          <div className="dashboard-action-save"><button type="submit" className="btn pri" disabled={busy || !canEdit || !changed}>Save pinned actions</button></div>
        </form>
      ) : action && root ? (
        <div className="dashboard-action-review">
          <p>{action.name === 'quote_accept' ? 'Record your decision on the selected quote.' : action.description}</p>
          <Suspense fallback={<p role="status">Opening action…</p>}>
            <PackActions root={root} draft={{ name: action.name, args: request.args ?? {} }} formOnly onBusy={setBusy}
              onOpenSource={(path) => { close(); openPath(path, { where: 'tab' }); }} />
          </Suspense>
        </div>
      ) : <p role="status" className="dashboard-action-review">This action is unavailable. Choose another action from the pack card.</p>}
    </dialog>
  );
}

export function DashboardActionOptions({ pack, selected, onChange }: { pack: string; selected: readonly string[]; onChange(names: string[]): void }) {
  return dashboardActionChoices(pack).map((tool) => (
    <label key={tool.name}>
      <input type="checkbox" checked={selected.includes(tool.name)} onChange={(e) => {
        onChange(e.currentTarget.checked ? [...selected, tool.name] : selected.filter((name) => name !== tool.name));
      }} />
      <span>{tool.title}</span>
    </label>
  ));
}
