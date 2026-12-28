// Passwords, passcodes and keys left lying in notes. Each one moves behind the lock and a link takes its place in the note.
// Nothing here ever shows a value whole.

import { useCallback, useEffect, useState } from 'react';
import { KIND_LABELS } from '../../../../../shared/secret-scan';
import type { ScanFindingView, ScanNoteView, ScanReport } from '../../../../../shared/secrets';
import { levelLabel } from '../../../../../shared/sensitivity';
import { plural } from '../../../../../shared/words';
import { pickLevel } from '../../../components/LevelPicker';
import * as A from '../../../state/actions';
import { showError, toast, useApp } from '../../../state/store';
import type { TabState } from '../../../state/workspace';
import { Btn, None, Part, Row, Rows, SheetPage, Wait } from '../../kit/parts';

type Found = { note: ScanNoteView; f: ScanFindingView };

export function Scan({ tab, back }: { tab: TabState; back(): void }) {
  const canEdit = useApp((s) => s.canEdit);
  const [report, setReport] = useState<ScanReport | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(true);
  const look = useCallback(async () => {
    setBusy(true);
    try {
      setReport(await window.nv.scan.run());
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => void look(), [look]);

  const nameOf = (f: ScanFindingView) => names[f.fp] ?? f.name;
  const move = async (all: Found[], say: (moved: number) => string) => {
    setBusy(true);
    try {
      const { moved, skipped, undoId } = await window.nv.scan.move(all.map(({ note, f }) => ({ path: note.path, fp: f.fp, name: nameOf(f) })));
      await look();
      toast([say(moved), ...skipped].join(' '), undoId ? { label: 'Undo', run: () => void window.nv.scan.undo(undoId).then((words) => (toast(words), look()), showError) } : undefined);
    } catch (err) {
      showError(err);
      setBusy(false);
    }
  };
  const ignore = (f: ScanFindingView) =>
    void window.nv.scan.ignore(f.fp, true).then(() => {
      void look();
      toast('Left as it is. It won’t be shown again.', { label: 'Undo', run: () => void window.nv.scan.ignore(f.fp, false).then(look, showError) });
    }, showError);

  const found: Found[] = (report?.notes ?? []).flatMap((note) => note.findings.map((f) => ({ note, f })));
  const crumb = <button type="button" onClick={back}>Locked</button>;
  if (!report) return <SheetPage tab={tab} crumb={crumb} title="Passwords left in your notes" lede="Looking through your notes."><Wait /></SheetPage>;
  return (
    <SheetPage
      tab={tab}
      crumb={crumb}
      title="Passwords left in your notes"
      lede={`${found.length ? `${plural(found.length, 'password or key', 'passwords and keys')} in ${plural(report.notes.length, 'note')}.` : `Looked through ${plural(report.scanned, 'note')} and found none.`}${report.ignored ? ` ${report.ignored} you said ${report.ignored === 1 ? 'isn’t' : 'aren’t'} left out.` : ''}`}
      acts={
        <>
          {found.length > 1 && <Btn kind="main" disabled={!canEdit || busy} onClick={() => void move(found, (n) => `Locked away ${n}. Each note holds a link instead.`)}>Lock all {found.length} away</Btn>}
          <Btn disabled={busy} onClick={() => void look()}>{busy ? 'Looking' : 'Look again'}</Btn>
        </>
      }
    >
      {report.notes.map((note) => (
        <Part key={note.path} name={<button type="button" className="tm-named" title="Open the note" onClick={() => A.openPath(note.path, { where: 'tab' })}>{note.title}</button>} count={note.level === 'open' ? undefined : levelLabel(note.level)} acts={note.findings.length > 1 && <Btn kind="quiet" disabled={!canEdit || busy} onClick={() => void move(note.findings.map((f) => ({ note, f })), (n) => `Locked away ${n} from ${note.title}.`)}>Lock these {note.findings.length} away</Btn>}>
          <ul className="tm-found">
            {note.findings.map((f) => (
              <li key={f.fp}>
                <input className="d-inplace" value={nameOf(f)} aria-label="What to call it" onChange={(e) => setNames({ ...names, [f.fp]: e.target.value })} />
                <span className="d-facts"><span>Line {f.line}</span><span>{f.confidence === 'high' ? KIND_LABELS[f.kind] : `Likely a ${KIND_LABELS[f.kind].toLowerCase()}`}</span><span>{f.context}</span></span>
                <Btn kind="quiet" title="Leave it, and don’t show it again" disabled={!canEdit || busy} onClick={() => ignore(f)}>Not a password</Btn>
                <Btn disabled={!canEdit || busy} onClick={() => void move([{ note, f }], () => `${nameOf(f)} is locked away.`)}>Lock it away</Btn>
              </li>
            ))}
          </ul>
        </Part>
      ))}
      {report.files.length > 0 && (
        <Part name="Files that may hold passwords" count={report.files.length}>
          <p className="d-said">A file can’t be changed here. Say who may read it, or keep what it holds behind the lock and delete it.</p>
          <Rows name="Files that may hold passwords">
            {report.files.map((f) => (
              <Row
                key={f.path}
                name={f.name}
                facts={f.path.split('/').slice(0, -1).join(' / ') || undefined}
                aside={levelLabel(f.level)}
                onOpen={() => A.openPath(f.path, { where: 'tab' })}
                acts={<Btn kind="quiet" disabled={!canEdit} onClick={(e) => pickLevel(e.currentTarget, f.path)}>Who may read it</Btn>}
              />
            ))}
          </Rows>
        </Part>
      )}
      {!found.length && !report.files.length && <None title="Your notes are clean">No password, passcode, card number or key is sitting in any of them.</None>}
    </SheetPage>
  );
}
