// Tidy up: what this week's look over your notes found, how much of each, and what would put each right: one press or one
// key, with the note beside it to judge by. Nothing is deleted for good, and each can be undone.

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { TidyLine, TidyProposal } from '../../../../main/weekly-tidy';
import { tidyPiles, type TidyPile } from '../../../../shared/tidy-piles';
import { tidyApplyWords, type TidyKind } from '../../../../shared/weekly-tidy';
import { plural } from '../../../../shared/words';
import { openMenu } from '../../components/Menu';
import { VaultTidyDialog } from '../../components/VaultTidy';
import { errorMessage } from '../../lib/errors';
import * as A from '../../state/actions';
import { showError, toast, useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { setBare, setGlance } from '../glance';
import { type Sum, Tally } from '../kit/figures';
import { keysFree } from '../kit/keys';
import { Btn, Cell, type Col, Keys, Ledger, None, Part, Row, Rows, SheetPage, Wait } from '../kit/parts';
import { called, inWords } from './places/parts';
import { TidyAll } from './projects/slips';
import { useUndoKey } from '../work/jobs';
import { some } from './today/say';

type Pile = TidyPile<TidyLine>;
/** Each kind as a part of the page, and as the words under its number. */
const KINDS: readonly { id: TidyKind; name: string; one: string; many: string }[] = [
  { id: 'broken-link', name: 'Links that lead nowhere', one: 'name leads nowhere', many: 'names lead nowhere' },
  { id: 'duplicate', name: 'Two of the same', one: 'pair the same', many: 'pairs the same' },
  { id: 'stale-reminder', name: 'Reminders gone by', one: 'reminder gone by', many: 'reminders gone by' },
  { id: 'wrong-place', name: 'Notes in an odd place', one: 'in an odd place', many: 'in an odd place' },
  { id: 'empty', name: 'Empty notes', one: 'empty note', many: 'empty notes' },
  { id: 'thin', name: 'Notes with almost nothing in them', one: 'nearly empty', many: 'nearly empty' },
  { id: 'marks', name: 'Hard to read', one: 'hard to read', many: 'hard to read' },
];
const COLS: readonly Col[] = [
  { id: 'what', label: 'What', w: 'minmax(220px, 1.25fr)' },
  { id: 'where', label: 'Where', w: 'minmax(170px, .75fr)', from: 'm' },
  { id: 'acts', w: 'minmax(148px, 372px)', end: true },
];
const waits = (l: TidyLine) => l.status === 'waiting' || l.status === 'failed';
const noteOf = (path: string) => called(A.titleOf(path));
/** The heading says what is wrong with it, so a line is the note's own name; a link is the name it leads to. */
const nameOf = ({ target, lines: [l] }: Pile) => (target !== undefined ? called(target.split('/').pop() || target) : l.kind === 'duplicate' || !l.paths[0] ? inWords(l.title) : noteOf(l.paths[0]));
/** What would put it right, on its button. */
function fixOf({ lines }: Pile): string {
  const { action } = lines[0];
  if (action.op === 'bin') return 'Delete it';
  if (action.op === 'unlink') return lines.length > 1 ? `Remove ${lines.length} links` : 'Remove link';
  // The line under its name says which note.
  if (action.op === 'relink') return lines.length > 1 ? `Link all ${lines.length} to it` : 'Link to it';
  return tidyApplyWords(action);
}
const sayOf = (p: Pile): string => {
  const l = p.lines[0];
  if (l.action.op === 'relink') return `“${noteOf(l.action.to)}” looks like the one meant.`;
  if (l.action.op === 'unlink') return l.among ? `${some(l.among, 'note is', 'notes are', true)} called that, so it leads to none of them.` : 'No note is called that yet.';
  return inWords(l.detail);
};
const DONE: Partial<Record<TidyLine['status'], string>> = { undone: 'Undone', skipped: 'Left as it was' };
/** What putting it right did. */
function didTo({ action }: TidyLine): string {
  if (action.op === 'relink') return `Leads to “${noteOf(action.to)}” now`;
  if (action.op === 'unlink') return 'The link is gone and the words stay';
  if (action.op === 'bin') return 'In Recently deleted';
  if (action.op === 'merge') return `One note now, “${noteOf(action.keep)}”`;
  if (action.op === 'move') return `In ${action.to.split('/').slice(0, -1).join(' / ') || 'the top of your notes'} now`;
  if (action.op === 'plain') return 'Set plain, with every word kept';
  return 'Marked done';
}
const day = (ms: number) => (new Date(ms).toDateString() === new Date().toDateString() ? 'today' : `on ${new Date(ms).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' })}`);

/** The notes it is in: the first two by name, the rest on a menu. */
function Places({ of }: { of: readonly string[] }) {
  const shown = of.length > 3 ? of.slice(0, 2) : of;
  const go = (p: string, e?: { ctrlKey: boolean; metaKey: boolean }) => A.openPath(p, { where: e?.ctrlKey || e?.metaKey ? 'beside' : 'tab' });
  return (
    <>
      {shown.map((p) => <button key={p} type="button" className="g-press" title={p} onClick={(e) => go(p, e)}>{noteOf(p)}</button>)}
      {shown.length < of.length && <button type="button" className="g-press" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, of.slice(2).map((p) => ({ label: noteOf(p), icon: 'file' as const, run: () => go(p) })))}>and {of.length - 2} more</button>}
    </>
  );
}

export function TidySheet({ tab, focused }: { tab: TabState; focused: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const [week, setWeek] = useState<TidyProposal | null | undefined>();
  const [wrong, setWrong] = useState('');
  const [busy, setBusy] = useState(false);
  const [only, setOnly] = useState('');
  const [slip, setSlip] = useState<'projects' | 'tasks' | null>(null);
  const root = useRef<HTMLDivElement>(null);

  const load = useCallback(() => window.nv.tidy.get().then((w) => (setWeek(w), setWrong('')), (err) => (setWeek(null), setWrong(errorMessage(err)))), []);
  useEffect(() => {
    void load();
    return window.nv.on.tidyChanged(() => void load());
  }, [load]);

  const left = useMemo(() => tidyPiles((week?.lines ?? []).filter(waits)), [week]);
  const settled = useMemo(() => tidyPiles((week?.lines ?? []).filter((l) => !waits(l)).toSorted((a, b) => (b.at ?? 0) - (a.at ?? 0)), (l) => l.status), [week]);
  const right = settled.filter((p) => p.lines[0].status === 'applied').length;
  const kinds = KINDS.map((k) => ({ ...k, of: left.filter((p) => p.kind === k.id) })).filter((k) => k.of.length);
  const sums: Sum<string>[] = [
    ...kinds.map((k) => ({ id: k.id, n: k.of.length, label: k.of.length === 1 ? k.one : k.many })),
    { id: 'settled', n: right, label: 'put right this week' },
  ];
  const at = sums.some((s) => s.id === only && s.n) ? only : '';

  // ── Doing it ──
  // The line after it is the next in hand, so a week's worth is worked down with one key.
  const next = useRef(-1);
  const rows = () => [...(root.current?.querySelectorAll<HTMLElement>('.d-row[data-id] > .d-row-main') ?? [])];
  useEffect(() => {
    if (next.current < 0) return;
    const list = rows();
    if (keysFree(root.current)) list[Math.min(next.current, list.length - 1)]?.focus();
    next.current = -1;
  }, [week]);
  const from = (el: Element | null) => (next.current = rows().findIndex((r) => r.closest('.d-row')?.contains(el)));
  // What takes the last one back, for Ctrl+Z.
  const last = useRef<(() => void) | undefined>(undefined);
  const run = async (job: () => Promise<string | undefined>, undo?: () => void) => {
    setBusy(true);
    last.current = undefined;
    try {
      const words = await job();
      last.current = undo;
      if (words) toast(inWords(words), undo && { label: 'Undo', run: undo });
    } catch (err) {
      showError(err);
    }
    await load();
    setBusy(false);
  };
  /** Each of them in turn. What could not be done says so on its own line, and the rest still are. */
  const each = async (lines: readonly TidyLine[], job: (id: string) => Promise<{ words?: string } | unknown>) => {
    let words: string | undefined;
    let wrong: unknown;
    for (const l of lines) await job(l.id).then((r) => (words = (r as { words?: string } | null)?.words), (err: unknown) => (wrong = err));
    if (wrong && !words) throw wrong;
    return words;
  };
  /** As it was, and waiting in the list again. */
  const again = (p: Pile) => void run(async () => (await each(p.lines, window.nv.tidy.again), undefined));
  // Last first: two lines may have changed the one note, and each goes back only from how it was left.
  const takeBack = async (lines: readonly TidyLine[], said: string) => {
    const words = await each(lines.toReversed(), window.nv.tidy.undo);
    await each(lines, window.nv.tidy.again);
    return words && said;
  };
  const back = (p: Pile) => void run(() => takeBack(p.lines, `“${nameOf(p)}” is as it was${p.lines.length > 1 ? ` in ${plural(p.lines.length, 'note')}` : ''}.`));
  const fix = (p: Pile) =>
    void run(async () => {
      const words = await each(p.lines, window.nv.tidy.apply);
      const { action } = p.lines[0];
      if (p.lines.length === 1) return words;
      const notes = plural(p.lines.length, 'note');
      return action.op === 'relink' ? `${notes} lead to “${noteOf(action.to)}” now.` : `The links are gone from ${notes}, and the words stay.`;
    }, () => back(p));
  const leave = (p: Pile) => void run(async () => (await each(p.lines, window.nv.tidy.skip), `“${nameOf(p)}” is left as it is, and isn’t brought up again for 30 days.`), () => again(p));
  /** The note they were all waiting for: every link to it leads somewhere once it is there. */
  const write = (p: Pile) =>
    void run(async () => {
      await A.openLink(p.target!, p.lines[0].paths[0], 'beside');
      await each(p.lines, window.nv.tidy.skip);
      return `“${nameOf(p)}” is there now, and ${p.lines.length === 1 ? 'the link leads' : `${plural(p.lines.length, 'link')} lead`} to it.`;
    });
  const lookAgain = () => void run(async () => void (await window.nv.tidy.prepare()));
  const all = () => {
    const were = left.flatMap((p) => p.lines);
    const undo = () =>
      void run(async () => {
        const done = new Set((await window.nv.tidy.get())?.lines.filter((l) => l.status === 'applied').map((l) => l.id));
        return takeBack(were.filter((l) => done.has(l.id)), 'All of them are as they were.');
      });
    void run(async () => {
      const { applied, failed } = await window.nv.tidy.applyAll();
      if (!failed) return `${left.length === 2 ? 'Both' : `All ${some(left.length, 'thing', 'things')}`} are put right.`;
      if (!applied) throw new Error('None of them could be put right. Each says why.');
      return `${plural(failed, 'line')} couldn’t be put right and ${failed === 1 ? 'says' : 'say'} why. The rest are.`;
    }, undo);
  };
  const no = !canEdit || busy;

  const undoKey = useUndoKey(focused, () => last.current?.());
  const onKeyDown = (e: KeyboardEvent) => {
    undoKey(e);
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || no) return;
    const row = (e.target as HTMLElement).closest<HTMLElement>('.d-row[data-id]');
    const p = row && left.find((x) => x.id === row.dataset.id);
    if (!p || !/^[flw]$/.test(e.key) || (e.key === 'w' && !missing(p))) return;
    e.preventDefault();
    from(row);
    if (e.key === 'f') fix(p);
    else if (e.key === 'l') leave(p);
    else write(p);
  };

  const first = left[0]?.lines[0].paths[0];
  useEffect(() => {
    if (week !== undefined) setBare(tab.id, !left.length);
    if (focused) setGlance(tab.id, first ? { path: first } : null);
  }, [tab.id, focused, week === undefined, first]); // eslint-disable-line react-hooks/exhaustive-deps

  const lede = !left.length ? undefined : `${some(left.length, 'thing', 'things', true)} to look over, found ${day(week!.preparedAt)}. Nothing goes for good, and each can be undone.`;
  return (
    <SheetPage
      tab={tab}
      room="wide"
      className="td-page"
      title="Tidy up"
      lede={lede}
      acts={left.length > 1 && <Btn kind="main" disabled={no} onClick={all}>Put them all right</Btn>}
      menu={() => [
        { label: 'Look again', icon: 'refresh', disabled: no, run: lookAgain },
        { label: 'Lines that have gone by', icon: 'clock', run: () => A.openSingle('gone-by', 'current') },
        { label: 'Tidy old things out of projects', icon: 'layers', disabled: !canEdit, run: () => setSlip('projects') },
        { label: 'Put tasks in their new shape', icon: 'task', disabled: !canEdit, run: () => setSlip('tasks') },
      ]}
    >
      {week === undefined ? (
        <Wait name="Looking over your notes" />
      ) : wrong || !week ? (
        <None title="Your notes can’t be looked over just now." act={<Btn onClick={() => void load()}>Try again</Btn>}>{wrong}</None>
      ) : (
        <div ref={root} onKeyDown={onKeyDown}>
          {left.length > 0 && (kinds.length > 1 || right > 0) && <Tally name="What was found" value={at} onChange={(id) => setOnly(at === id ? '' : id)} of={sums} />}
          {!left.length && (
            <None title={settled.length ? 'That is all for this week.' : 'Everything is tidy.'} act={<Btn disabled={no} onClick={lookAgain}>Look again</Btn>}>
              {settled.length ? 'Your notes are looked over again next week.' : 'No two notes the same, no links that lead nowhere, no empty notes and no reminders gone by.'}
            </None>
          )}
          {at !== 'settled' && kinds.filter((k) => !at || k.id === at).map((k, i) => (
            <Part key={k.id} name={k.name} count={k.of.length}>
              <Ledger name={k.name} cols={k.id === 'broken-link' ? COLS.map((c) => (c.id === 'what' ? { ...c, label: 'The name' } : c.id === 'where' ? { ...c, label: 'Linked from' } : c)) : COLS} bare={i > 0 && k.id !== 'broken-link'}>
                {k.of.map((p) => {
                  const paths = [...new Set(p.lines.map((l) => l.paths[0]).filter(Boolean))];
                  const failed = p.lines.find((l) => l.status === 'failed' && l.words)?.words;
                  const folder = paths[0]?.split('/').slice(0, -1).join(' / ');
                  return (
                    <Row
                      key={p.id}
                      data={{ 'data-id': p.id }}
                      name={nameOf(p)}
                      say={sayOf(p)}
                      facts={<>{failed && <span data-tone="late">{inWords(failed)}</span>}{p.target !== undefined && <span data-below="m">In {plural(paths.length, 'note')}</span>}</>}
                      title={p.target === undefined ? paths[0] : undefined}
                      onOpen={(e) => paths[0] && A.openPath(paths[0], { where: A.whereOf(e) })}
                      onNear={() => paths[0] && setGlance(tab.id, { path: paths[0] })}
                      cells={
                        <>
                          <Cell from="m" stack>{p.target !== undefined ? <Places of={paths} /> : folder || 'Not in a folder'}</Cell>
                          <Cell end>
                            <span className="td-acts">
                              <Btn kind="quiet" disabled={no} onClick={(e) => (from(e.currentTarget), leave(p))}>{p.lines.length > 1 ? 'Leave them' : 'Leave it'}</Btn>
                              {missing(p) && <Btn kind="quiet" disabled={no} title={`Start the note called ${nameOf(p)}`} onClick={() => write(p)}>Write it</Btn>}
                              <Btn disabled={no} onClick={(e) => (from(e.currentTarget), fix(p))}>{fixOf(p)}</Btn>
                            </span>
                          </Cell>
                        </>
                      }
                      menu={() => [
                        ...paths.slice(0, 12).map((x) => ({ label: `Open ${noteOf(x)}`, icon: 'forward' as const, run: () => A.openPath(x, { where: 'tab' }) })),
                        { separator: true },
                        { label: fixOf(p), icon: 'check', hotkey: 'F', disabled: no, run: () => fix(p) },
                        ...(missing(p) ? [{ label: 'Write that note', icon: 'pencil' as const, hotkey: 'W', disabled: no, run: () => write(p) }] : []),
                        { label: p.lines.length > 1 ? 'Leave them' : 'Leave it', icon: 'close', hotkey: 'L', disabled: no, run: () => leave(p) },
                      ]}
                    />
                  );
                })}
              </Ledger>
            </Part>
          ))}
          {settled.length > 0 && (!at || at === 'settled') && (
            <Part name="Settled this week" count={settled.length}>
              <Rows name="Settled this week">
                {settled.map((p) => {
                  const { status, action } = p.lines[0];
                  return (
                    <Row
                      key={p.id}
                      name={nameOf(p)}
                      facts={<><span>{status === 'applied' ? didTo(p.lines[0]) : KINDS.find((k) => k.id === p.kind)!.name}</span>{p.lines.length > 1 && <span>In {plural(p.lines.length, 'note')}</span>}</>}
                      aside={DONE[status]}
                      always
                      onOpen={action.op !== 'bin' && p.lines[0].paths[0] ? (e) => A.openPath(p.lines[0].paths[0], { where: A.whereOf(e) }) : undefined}
                      acts={<Btn kind="quiet" disabled={no} onClick={() => (status === 'applied' ? back(p) : again(p))}>{status === 'applied' ? 'Undo' : 'Bring back'}</Btn>}
                    />
                  );
                })}
              </Rows>
            </Part>
          )}
          {left.length > 0 && at !== 'settled' && <Keys of={[['↑ ↓', 'move'], ['F', 'put it right'], ['W', 'write the note'], ['L', 'leave it'], ['Enter', 'open'], ['Right click', 'everything else']]} />}
        </div>
      )}
      {slip === 'projects' && <TidyAll onClose={() => setSlip(null)} onDone={() => void load()} />}
      {slip === 'tasks' && <VaultTidyDialog onClose={() => setSlip(null)} />}
    </SheetPage>
  );
}

/** A name no note has: it can be written. */
const missing = (p: Pile) => p.lines[0].action.op === 'unlink' && !p.lines[0].among;
