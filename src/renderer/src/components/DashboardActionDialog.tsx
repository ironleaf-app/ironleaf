// What the buttons on a pack's card do: one of the pack's jobs, filled in and done with a way back. And the choosing of
// which jobs the card has buttons for.

import { useEffect, useState } from 'react';
import { dashboardActionChoices, dashboardActionNames, packSource, setDashboardActions } from '../../../shared/dashboard';
import { moduleInfo, partOn } from '../../../shared/life-modules';
import { partForTool } from '../../../shared/module-tools';
import { readBoardText } from '../../../shared/project-canvas';
import type { ChatResult } from '../../../shared/types';
import { Btn, Field, Row, Rows, Slip, Tick, Wait } from '../desk/kit/parts';
import { Ask } from '../desk/sheets/places/Ask';
import { Answered } from '../desk/work/Marked';
import { saidTitle } from '../desk/work/notes';
import { errorMessage } from '../lib/errors';
import { wikilinkFromClick } from '../lib/markdownRender';
import * as A from '../state/actions';
import { offerDashboardUndo } from '../state/dashboardBuilder';
import { docs } from '../state/docs';
import type { DashboardActionRequest } from '../state/modals';
import { moduleChanged, setModule, useModules } from '../state/modules';
import { loadNotes, useApp } from '../state/store';

type Asked<K> = { of: Extract<DashboardActionRequest, { kind: K }>; root: string; onClose(): void };

export function DashboardActionDialog({ request, onClose }: { request: DashboardActionRequest; onClose(): void }) {
  const now = useApp((s) => s.vault?.path);
  const [root] = useState(now);
  // It belongs to the notes it was opened on.
  useEffect(() => void (now !== root && onClose()), [now, root, onClose]);
  return request.kind === 'run' ? <Job of={request} root={root!} onClose={onClose} /> : <Choose of={request} root={root!} onClose={onClose} />;
}

// ── One job ──

interface Shape {
  type?: string;
  description?: string;
  enum?: string[];
}
const NAMES: Record<string, string> = { did: 'What was done', query: 'Words to look for' };
const nameOf = (key: string) => NAMES[key] ?? key.charAt(0).toLocaleUpperCase('en-AU') + key.slice(1).replaceAll('_', ' ');
const boxOf = ({ type, description = '' }: Shape) => (type === 'number' || type === 'integer' ? 'number' : /YYYY-MM-DD/.test(description) ? 'date' : /HH:MM/.test(description) ? 'time' : 'text');
const valueOf = (f: Shape, words: string) => (f.type === 'boolean' ? words === 'yes' : boxOf(f) === 'number' ? Number(words) : words);

function Job({ of, root, onClose }: Asked<'run'>) {
  const job = dashboardActionChoices(of.pack).find((t) => t.name === of.name)!;
  const switches = useModules();
  const part = partForTool(job.name);
  const off = part && !partOn(switches, of.pack, part) ? moduleInfo(of.pack)!.parts.find((p) => p.id === part)!.name : null;
  const canEdit = useApp((s) => s.canEdit);
  const fields = Object.entries(job.input) as [string, Shape][];
  const needs = (key: string) => !!job.required?.includes(key);
  const first = fields.filter(([key]) => needs(key) || of.args?.[key] != null);
  const rest = first.length ? fields.filter((f) => !first.includes(f)) : [];
  // One that only looks something up, and needs nothing to do it, answers straight away.
  const [asking, setAsking] = useState(!job.readOnly || first.length > 0 || !!off);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(of.args ?? {}).map(([key, v]) => [key, String(v)])));
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState('');
  const [result, setResult] = useState<ChatResult | null>(null);

  const changed = () => {
    moduleChanged();
    void loadNotes();
  };
  const go = async (what: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setWrong('');
    try {
      await what();
    } catch (err) {
      setWrong(errorMessage(err));
    }
    setBusy(false);
  };
  const run = () =>
    go(async () => {
      const said = Object.entries(values).filter(([, v]) => v.trim());
      const r = await window.nv.ai.packAction(root, job.name, Object.fromEntries(said.map(([key, v]) => [key, valueOf(job.input[key] as Shape, v)])));
      if (r.error && !r.changes) throw new Error(r.error);
      setResult(r);
      setAsking(false);
      if (r.changes) changed();
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it opens
  useEffect(() => void (!asking && run()), []);
  const undo = (turn: string) =>
    go(async () => {
      const r = await window.nv.ai.undo(turn);
      if (!r.ok) throw new Error(r.words);
      setResult({ text: r.words, sources: [] });
      changed();
    });
  const leave = () => !busy && onClose();
  const open = (path: string) => {
    onClose();
    void A.openLink(path, undefined, 'tab');
  };

  const draw = ([key, f]: [string, Shape]) => {
    const kind = boxOf(f);
    const box = { className: 'd-box', required: needs(key), value: values[key] ?? '', onChange: (e: { target: { value: string } }) => setValues((v) => ({ ...v, [key]: e.target.value })) };
    const choices = f.enum ?? (f.type === 'boolean' ? ['yes', 'no'] : null);
    return (
      <Field key={key} name={nameOf(key)} help={kind === 'text' || kind === 'number' ? f.description?.replace(/ \(optional[^)]*\)/, '') : undefined}>
        {choices ? (
          <select {...box}>
            <option value="" />
            {choices.map((c) => <option key={c} value={c}>{nameOf(c)}</option>)}
          </select>
        ) : (
          <input {...box} type={kind} step={kind === 'number' ? 'any' : undefined} />
        )}
      </Field>
    );
  };
  const paths = result && !asking ? [...new Set([...(result.changes?.paths ?? []), ...result.sources.map((s) => s.path)])].filter((p) => !result.text.includes(p)).slice(0, 4) : [];

  return (
    <Slip name={job.title} onClose={leave}>
      <form
        className="d-slip-in"
        aria-busy={busy || undefined}
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <h2>{job.title}</h2>
        {asking ? (
          <>
            <div className="d-form">{(first.length ? first : fields).map(draw)}</div>
            {rest.length > 0 && <details><summary className="d-link">More, if you like</summary><div className="d-form">{rest.map(draw)}</div></details>}
          </>
        ) : result ? (
          <div
            role="status"
            onClick={(e) => {
              const to = wikilinkFromClick(e);
              if (to === null) return;
              e.preventDefault();
              open(to);
            }}
          >
            <Answered text={result.text} />
            {paths.map((p) => <p key={p}><button type="button" className="d-link" onClick={() => open(p)}>{saidTitle(A.titleOf(p))}</button></p>)}
          </div>
        ) : (
          !wrong && <Wait lines={3} name="Looking it up" />
        )}
        {wrong && <p className="sl-wrong" role="alert">{wrong}</p>}
        <div className="d-slip-acts">
          {!asking && fields.length > 0 && <Btn kind="quiet" disabled={busy} onClick={() => setAsking(true)}>{job.readOnly ? 'Look again' : 'Do another'}</Btn>}
          {!asking && result?.changes && <Btn disabled={busy} onClick={() => void undo(result.changes!.turnId)}>Undo</Btn>}
          {asking && <Btn kind="quiet" disabled={busy} onClick={leave}>Cancel</Btn>}
          {!asking ? <Btn kind="main" autoFocus disabled={busy} onClick={leave}>Done</Btn>
            : off ? <Btn kind="main" disabled={busy || !canEdit} onClick={() => void go(() => setModule(of.pack, true, part))}>Switch on {off}</Btn>
            : <Btn kind="main" type="submit" disabled={busy || (!job.readOnly && !canEdit)}>{job.readOnly ? 'Look' : job.title}</Btn>}
        </div>
      </form>
    </Slip>
  );
}

// ── Which jobs have a button ──

function Choose({ of, root, onClose }: Asked<'edit'>) {
  const canEdit = useApp((s) => s.canEdit);
  const read = (text: string) => {
    const { board, damaged } = readBoardText(text);
    const source = damaged ? undefined : packSource(board.nodes.find((n) => n.id === of.card));
    const pack = String(source?.value ?? '');
    return { board, pack, names: dashboardActionNames(pack, (source as { actions?: unknown } | undefined)?.actions) };
  };
  const [was] = useState(() => read(docs.text(of.canvas) ?? ''));
  const [names, setNames] = useState(was.names);
  const flip = (name: string) => setNames((now) => (now.includes(name) ? now.filter((n) => n !== name) : [...now, name]));
  const keep = async () => {
    const before = await docs.readThrough(of.canvas);
    const now = read(before);
    if (now.pack !== was.pack || now.names.join() !== was.names.join()) throw new Error('This card changed in the meantime. Close this and open it again.');
    const after = JSON.stringify(setDashboardActions(now.board, of.card, names), null, 2);
    if ((await docs.writeThrough(of.canvas, after, 'dashboard-actions'))?.ok === false) throw new Error('The dashboard changed while this was being kept. Try again.');
    onClose();
    offerDashboardUndo(of.canvas, root, before, after, 'The card’s buttons are changed.', 'The card’s buttons are back as they were.');
  };
  return (
    <Ask title={`Buttons on the ${moduleInfo(was.pack)?.name ?? 'pack'} card`} say="What you tick is a press away on the card." ok="Keep these" onGo={canEdit && names.join() !== was.names.join() ? keep : undefined} onClose={onClose}>
      <Rows name="Buttons">
        {dashboardActionChoices(was.pack).map((t) => <Row key={t.name} name={t.title} tick={<Tick on={names.includes(t.name)} name={t.title} disabled={!canEdit} onChange={() => flip(t.name)} />} onOpen={() => flip(t.name)} />)}
      </Rows>
    </Ask>
  );
}
