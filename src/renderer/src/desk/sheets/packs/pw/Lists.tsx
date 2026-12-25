// Records kept as lines of one list: a record changed on two PCs (choose the version to keep), and the one-time tidy of
// made notes into that list. Bills and Systems keep theirs this way.

import { useState } from 'react';
import { dueWords } from '../../../../../../shared/finance';
import { todayIso } from '../../../../../../shared/health';
import { plural } from '../../../../../../shared/words';
import { moduleChanged } from '../../../../state/modules';
import { showError, toast, useApp } from '../../../../state/store';
import { Btn, Part } from '../../../kit/parts';
import { wrote } from './parts';

export interface Conflict {
  name: string;
  kept: Record<string, string>;
  keptNote: string | null;
  others: { name: string; cells: Record<string, string>; note: string | null }[];
}

/** A cell as it reads: a [[link]] is its name, a day is said as one. */
const plain = (v: string | null | undefined) => {
  const words = String(v ?? '').replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g, (_m, to: string, as?: string) => (as ?? to.split('/').pop()!.replace(/\.md$/i, '')).trim()).trim();
  return /^\d{4}-\d\d-\d\d$/.test(words) ? dueWords(words, todayIso()) : words;
};

/** Each version beside the others, only where they differ, with one press to keep one. `labels`: the list's columns. */
export function TwoVersions({ conflict, labels, keep }: { conflict: Conflict; labels: Record<string, string>; keep(version: number): Promise<{ words: string }> }) {
  const canEdit = useApp((s) => s.canEdit);
  const [busy, setBusy] = useState(false);
  const versions = [{ name: conflict.name, cells: conflict.kept, note: conflict.keptNote }, ...conflict.others];
  const cell = (v: (typeof versions)[number], k: string) => (k === 'name' ? v.name : k === 'note' ? plain(v.note) : plain(v.cells[k]));
  const differ = Object.entries({ name: 'Name', ...labels }).filter(([k]) => new Set(versions.map((v) => cell(v, k))).size > 1);
  const choose = (i: number) => {
    setBusy(true);
    void wrote(keep(i).then((r) => r.words)).finally(() => setBusy(false));
  };
  return (
    <Part name="Changed on two PCs">
      <p className="d-said">{conflict.name} was changed on two PCs, so both versions were kept. Choose the one to go on with.</p>
      <div className="d-table-box pw-after">
        <table className="d-table" aria-label={`Versions of ${conflict.name}`}>
          <thead><tr><th /><th>Shown now</th>{conflict.others.map((_, i) => <th key={i}>{conflict.others.length > 1 ? `Version ${i + 2}` : 'The other version'}</th>)}</tr></thead>
          <tbody>
            {differ.map(([k, label]) => <tr key={k}><td>{label}</td>{versions.map((v, i) => <td key={i}>{cell(v, k) || 'Not set'}</td>)}</tr>)}
            <tr><td />{versions.map((_, i) => <td key={i}><Btn disabled={!canEdit || busy} onClick={() => choose(i)}>Keep this one</Btn></td>)}</tr>
          </tbody>
        </table>
      </div>
    </Part>
  );
}

export interface Move {
  offer: boolean;
  deferred: boolean;
  done: { folded: number } | null;
  interrupted: boolean;
  undoable: boolean;
  counts: { fold: number; stay: number };
  missingLists: string[];
  missingWords: string[];
  stoppedWords?: string[];
}
interface Preview {
  words: string[];
  fold: { rel: string; name: string; why: string }[];
  stay: { rel: string; name: string; why: string }[];
  pcsBlock: { words: string } | null;
  clash: string | null;
}

/** The tidy, offered once and quietly: what would change is shown first, it can be put back, and it never runs by
 *  itself. `by`: who made the notes; `into`: the list they go to. */
export function Tidy({ move, by, into, job }: { move?: Move; by: string; into: string; job(name: 'Preview' | 'Run' | 'Undo' | 'Resume' | 'Defer'): Promise<unknown> }) {
  const canEdit = useApp((s) => s.canEdit);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  if (!move || !canEdit) return null;
  const did = (p: Promise<unknown>) => {
    setBusy(true);
    return p.finally(() => setBusy(false));
  };
  const back = <Btn disabled={busy} onClick={() => void did(wrote(job('Undo')))}>Put them back</Btn>;
  const look = (words: string) => <Btn disabled={busy} onClick={() => void did(job('Preview').then((p) => setPreview(p as Preview), showError))}>{busy ? 'Looking…' : words}</Btn>;
  const run = () => did(job('Run').then((words) => {
    moduleChanged();
    setPreview(null);
    toast(String(words), { label: 'Undo', run: () => void wrote(job('Undo')) }, 12000);
  }, showError));
  if (move.missingLists.length) return <Part name="A list is missing"><p className="d-said">{move.missingWords.join(' ')}</p>{move.undoable && <div className="d-bar pw-after">{back}</div>}</Part>;
  if (move.interrupted)
    return (
      <Part name="Tidying up stopped part way">
        <p className="d-said">{move.stoppedWords?.length ? move.stoppedWords.join(' ') : 'Nothing is half done: carry on, or put back what moved so far.'}</p>
        <div className="d-bar pw-after"><Btn kind="main" disabled={busy} onClick={() => void did(wrote(job('Resume')))}>Carry on</Btn>{back}</div>
      </Part>
    );
  if (preview) {
    const blocked = preview.pcsBlock?.words ?? preview.clash;
    return (
      <Part name="Tidying up">
        <p className="d-said">{preview.words.join(' ')}</p>
        {blocked && <p className="d-said d-late">{blocked}</p>}
        <div className="d-spread pw-after">
          {([['Go into the list', preview.fold], ['Stay as notes', preview.stay]] as const).map(([name, of]) => of.length > 0 && (
            <div key={name}>
              <p className="d-count">{name}, {of.length}</p>
              {of.map((s) => <p key={s.rel} className="d-said">{s.name} <span className="d-count">{s.why}</span></p>)}
            </div>
          ))}
        </div>
        <div className="d-bar pw-after">{!blocked && preview.fold.length > 0 && <Btn kind="main" disabled={busy} onClick={() => void run()}>{busy ? 'Tidying…' : 'Tidy them up'}</Btn>}<Btn disabled={busy} onClick={() => setPreview(null)}>Leave them</Btn></div>
      </Part>
    );
  }
  if (move.done) return move.undoable ? <p className="d-said pw-foot-word">{plural(move.done.folded, 'note')} {by} went into {into}. <button type="button" className="d-link" disabled={busy} onClick={() => void did(wrote(job('Undo')))}>Put them back</button></p> : null;
  if (move.offer)
    return (
      <Part name="Tidying up">
        <p className="d-said">{plural(move.counts.fold, 'note')} {by} could go into {into}. {move.counts.stay ? `The ${move.counts.stay} with your own words stay as notes.` : ''}</p>
        <div className="d-bar pw-after">{look('See what would change')}<Btn kind="quiet" disabled={busy} onClick={() => void did(wrote(job('Defer')))}>Not now</Btn></div>
      </Part>
    );
  if (move.deferred && move.counts.fold) return <p className="pw-foot-word">{look(`Tidy ${plural(move.counts.fold, 'note')} into ${into}`)}</p>;
  return null;
}
