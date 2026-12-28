// The update as it will be sent (copied, or saved as Word or PDF, then marked as sent), and older weeks written by hand
// in one long note brought in as updates of their own.

import { useEffect, useState } from 'react';
import type { WeeklyUpdate } from '../../../../../../shared/weekly-updates';
import { plural } from '../../../../../../shared/words';
import * as A from '../../../../state/actions';
import { moduleChanged } from '../../../../state/modules';
import { showError, toast, useApp } from '../../../../state/store';
import { workDid } from '../../../../state/workModules';
import { Btn, Part, Row, Rows, Slip, Wait } from '../../../kit/parts';
import { listed } from '../ph';
import { call, markSent, savePdf, saveWord, weekName, type Saved, type WeeklyView } from './week';

export function SendSlip({ view, u, onClose }: { view: WeeklyView; u: WeeklyUpdate; onClose(): void }) {
  const canEdit = useApp((s) => s.canEdit);
  const [text, setText] = useState<string | null>(null);
  const [did, setDid] = useState<Partial<Saved> | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => void call<string>('export-text', u.path).then(setText, showError), [u]);
  const run = (job: () => Promise<Partial<Saved> | null>) => {
    setBusy(true);
    void job().then((r) => r && setDid(r), showError).finally(() => setBusy(false));
  };
  const copy = () => run(async () => (await navigator.clipboard.writeText(text ?? ''), { said: 'Copied, ready to paste into an email or a chat.' }));
  const mark = canEdit && did && u.status !== 'Sent';
  return (
    <Slip wide name="Send the update" onClose={onClose}>
      <div className="d-slip-in">
        <h2>{weekName(u.week, view.today)}{u.audience && `, to ${u.audience}`}</h2>
        {text === null ? <Wait lines={8} /> : <pre className="ph-letter" tabIndex={0} aria-label="The update as text">{text}</pre>}
        <p className="d-slip-say" role="status">
          {did ? <>{did.said}{did.file && <> <button type="button" className="d-link" onClick={() => void window.nv.exports.reveal(did.file!)}>Show it</button></>}{mark && ' Once it has gone, mark it as sent.'}</> : 'This is what is copied. Word and PDF are laid out in your brand’s colours.'}
        </p>
        <div className="d-slip-acts">
          <Btn onClick={onClose}>Close</Btn>
          <Btn disabled={busy} onClick={() => run(() => saveWord(u))}>Save as Word</Btn>
          <Btn disabled={busy} onClick={() => run(() => savePdf(u, view.projects))}>Save as PDF</Btn>
          <Btn kind={mark ? undefined : 'main'} disabled={busy || text === null} onClick={copy}>{mark ? 'Copy it again' : 'Copy it'}</Btn>
          {mark && <Btn kind="main" onClick={() => void markSent(u).then((r) => r !== null && onClose())}>Mark as sent</Btn>}
        </div>
      </div>
    </Slip>
  );
}

interface ImportPlan {
  title: string;
  audience: string;
  weeks: { week: string; exists: boolean; attachments: number; sections: { name: string; project: string; metrics: number; progress: number }[] }[];
}

export function ImportSlip({ view, path, onClose }: { view: WeeklyView; path: string; onClose(): void }) {
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => void call<ImportPlan>('import-plan', path).then(setPlan, (e) => (showError(e), onClose())), [path]); // eslint-disable-line react-hooks/exhaustive-deps
  const fresh = plan?.weeks.filter((w) => !w.exists).length ?? 0;
  const bring = async () => {
    setBusy(true);
    const r = await workDid(call<{ created: string[]; words: string }>('import', path), '');
    setBusy(false);
    if (!r) return;
    toast(r.words, r.created.length ? { label: 'Undo', run: () => void A.trashPaths(r.created).then(moduleChanged) } : undefined);
    onClose();
  };
  return (
    <Slip wide name="Bring in older updates" onClose={() => !busy && onClose()}>
      <div className="d-slip-in">
        <h2>Bring in {plan?.title ?? 'older updates'}</h2>
        <p className="d-slip-say">Each week becomes its own update with every line kept: how things were going, what moved, the numbers and the files. The note itself stays as it is.{plan?.audience && ` They went to ${plan.audience}, as the note says.`}</p>
        {!plan ? <Wait lines={5} name="Reading the note" /> : (
          <div className="ph-choose">
            <Part name="Weeks" count={plan.weeks.length}>
              <Rows name="Weeks">
                {plan.weeks.map((w) => (
                  <Row
                    key={w.week}
                    name={weekName(w.week, view.today)}
                    say={listed(w.sections.map((s) => s.name))}
                    facts={<><span>{plural(w.sections.reduce((n, s) => n + s.progress, 0), 'line')}</span><span>{plural(w.sections.reduce((n, s) => n + s.metrics, 0), 'number')}</span>{w.attachments > 0 && <span>{plural(w.attachments, 'file')}</span>}</>}
                    aside={w.exists ? 'Already here' : undefined}
                    done={w.exists}
                  />
                ))}
              </Rows>
            </Part>
          </div>
        )}
        <div className="d-slip-acts">
          <Btn disabled={busy} onClick={onClose}>Not now</Btn>
          <Btn kind="main" disabled={busy || !fresh} onClick={() => void bring()}>{fresh || !plan ? `Bring in ${plural(fresh, 'week')}` : 'Nothing new to bring in'}</Btn>
        </div>
      </div>
    </Slip>
  );
}
