// Tidy up: what this week's look over your notes found, a line each with what would put it right. Nothing is deleted for
// good, and each can be undone.

import { useCallback, useEffect, useState } from 'react';
import type { TidyLine, TidyProposal } from '../../../../main/weekly-tidy';
import { tidyApplyWords } from '../../../../shared/weekly-tidy';
import { VaultTidyDialog } from '../../components/VaultTidy';
import { errorMessage } from '../../lib/errors';
import * as A from '../../state/actions';
import { showError, toast, useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { Btn, None, Part, Row, Rows, SheetPage, Wait } from '../kit/parts';
import { called, inWords } from './places/parts';
import { TidyAll } from './projects/slips';
import { some } from './today/say';

const KINDS: [TidyLine['kind'], string][] = [['duplicate', 'Two of the same'], ['broken-link', 'Links that lead nowhere'], ['stale-reminder', 'Reminders gone by'], ['wrong-place', 'Notes in an odd place'], ['empty', 'Empty notes'], ['thin', 'Notes with hardly a word']];
const waits = (l: TidyLine) => l.status === 'waiting' || l.status === 'failed';
const fixWords = (l: TidyLine) => (l.action.op === 'bin' ? 'Delete it' : tidyApplyWords(l.action));
/** The heading says what is wrong with it, so a line is the note's own name. */
const nameOf = (l: TidyLine) => (l.kind === 'duplicate' || !l.paths[0] ? inWords(l.title) : called(A.titleOf(l.paths[0])));
const day = (ms: number) => (new Date(ms).toDateString() === new Date().toDateString() ? 'today' : `on ${new Date(ms).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' })}`);

export function TidySheet({ tab }: { tab: TabState; focused: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const [week, setWeek] = useState<TidyProposal | null | undefined>();
  const [wrong, setWrong] = useState('');
  const [busy, setBusy] = useState(false);
  const [slip, setSlip] = useState<'projects' | 'tasks' | null>(null);

  const load = useCallback(() => window.nv.tidy.get().then((w) => (setWeek(w), setWrong('')), (err) => (setWeek(null), setWrong(errorMessage(err)))), []);
  useEffect(() => {
    void load();
    return window.nv.on.tidyChanged(() => void load());
  }, [load]);
  const run = async (job: () => Promise<{ words?: string } | unknown>, undo?: string) => {
    setBusy(true);
    try {
      const words = ((await job()) as { words?: string } | null)?.words;
      if (words) toast(inWords(words), undo ? { label: 'Undo', run: () => void run(() => window.nv.tidy.undo(undo)) } : undefined);
    } catch (err) {
      showError(err);
    }
    await load();
    setBusy(false);
  };
  const lines = week?.lines ?? [];
  const left = lines.filter(waits);
  const settled = lines.filter((l) => !waits(l));
  const lookAgain = () => void run(() => window.nv.tidy.prepare());
  const no = !canEdit || busy;
  return (
    <SheetPage
      tab={tab}
      title="Tidy up"
      lede={left.length ? `${some(left.length, 'thing', 'things', true)} to look over, found ${day(week!.preparedAt)}. Nothing goes for good, and each can be undone.` : undefined}
      acts={left.length > 1 && <Btn kind="main" disabled={no} onClick={() => void run(() => window.nv.tidy.applyAll())}>Do them all</Btn>}
      menu={() => [
        { label: 'Look again', icon: 'refresh', disabled: no, run: lookAgain },
        { label: 'Tidy old things out of projects', icon: 'layers', disabled: !canEdit, run: () => setSlip('projects') },
        { label: 'Put tasks in their new shape', icon: 'task', disabled: !canEdit, run: () => setSlip('tasks') },
      ]}
    >
      {week === undefined ? (
        <Wait name="Looking over your notes" />
      ) : wrong || !week ? (
        <None title="Your notes can’t be looked over just now." act={<Btn onClick={() => void load()}>Try again</Btn>}>{wrong}</None>
      ) : (
        <>
          {!left.length && (
            <None title={lines.length ? 'That is all for this week.' : 'Everything is tidy.'} act={<Btn disabled={no} onClick={lookAgain}>Look again</Btn>}>
              {lines.length ? 'Your notes are looked over again next week.' : 'No two notes the same, no links that lead nowhere, no empty notes and no reminders gone by.'}
            </None>
          )}
          {KINDS.map(([kind, name]) => {
            const of = left.filter((l) => l.kind === kind);
            return of.length > 0 && (
              <Part key={kind} name={name} count={of.length}>
                <Rows name={name} className="pl-fixes">
                  {of.map((l) => (
                    <Row
                      key={l.id}
                      name={nameOf(l)}
                      say={inWords(l.detail)}
                      facts={l.status === 'failed' && l.words && <span data-tone="late">{inWords(l.words)}</span>}
                      title={l.paths[0]}
                      onOpen={(e) => l.paths[0] && A.openPath(l.paths[0], { where: A.whereOf(e) })}
                      always
                      acts={<><Btn kind="quiet" disabled={no} onClick={() => void run(() => window.nv.tidy.skip(l.id))}>Leave it</Btn><Btn disabled={no} onClick={() => void run(() => window.nv.tidy.apply(l.id), l.id)}>{fixWords(l)}</Btn></>}
                      menu={() => [
                        ...l.paths.map((p) => ({ label: `Open ${p.replace(/\.md$/i, '').replaceAll('/', ' / ')}`, icon: 'forward' as const, run: () => A.openPath(p, { where: 'tab' }) })),
                        { separator: true },
                        { label: fixWords(l), icon: 'check', disabled: no, run: () => void run(() => window.nv.tidy.apply(l.id), l.id) },
                        { label: 'Leave it', icon: 'close', disabled: no, run: () => void run(() => window.nv.tidy.skip(l.id)) },
                      ]}
                    />
                  ))}
                </Rows>
              </Part>
            );
          })}
          {settled.length > 0 && (
            <Part name="Settled this week" count={settled.length}>
              <Rows name="Settled this week" className="pl-fixes">
                {settled.map((l) => (
                  <Row key={l.id} name={nameOf(l)} aside={l.status === 'applied' ? 'Done' : l.status === 'undone' ? 'Undone' : 'Left as it was'} always acts={l.status === 'applied' && <Btn kind="quiet" disabled={no} onClick={() => void run(() => window.nv.tidy.undo(l.id))}>Undo</Btn>} />
                ))}
              </Rows>
            </Part>
          )}
        </>
      )}
      {slip === 'projects' && <TidyAll onClose={() => setSlip(null)} onDone={() => void load()} />}
      {slip === 'tasks' && <VaultTidyDialog onClose={() => setSlip(null)} />}
    </SheetPage>
  );
}
