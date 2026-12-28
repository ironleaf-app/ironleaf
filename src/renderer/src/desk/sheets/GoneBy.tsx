// Gone by: the lines in your notes that are probably no longer true, each in its own words with why, and what to do about
// it on one press or one key. What finds them is src/shared/gone-by.ts.

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { GoneKind, GoneLine } from '../../../../shared/gone-by';
import { openMenu, type MenuItem } from '../../components/Menu';
import { errorMessage } from '../../lib/errors';
import { checkAgain, lengths, outOfDate, type Undo } from '../../parts/days/checking';
import { goneByIs } from '../../parts/days/count';
import { happened, moveTo, newDays, putAside, type Did } from '../../parts/days/gone';
import { DaysTry } from '../../parts/days/Try';
import * as A from '../../state/actions';
import { showError, toast, useApp } from '../../state/store';
import { setBare, setGlance } from '../glance';
import { type Sum, Tally } from '../kit/figures';
import { keysFree } from '../kit/keys';
import { Btn, Cell, type Col, Keys, Ledger, None, Part, Row, SheetPage, useMore, Wait } from '../kit/parts';
import type { SheetProps } from '../sheet';
import { useUndoKey } from '../work/jobs';
import { called } from './places/parts';
import { some } from './today/say';

const KINDS: readonly { id: GoneKind; name: string; one: string; many: string }[] = [
  { id: 'plan', name: 'Was going to happen', one: 'was going to happen', many: 'were going to happen' },
  { id: 'until', name: 'Said until a day', one: 'said until a day', many: 'said until a day' },
  { id: 'check', name: 'Due to be checked', one: 'due to be checked', many: 'due to be checked' },
  { id: 'old', name: 'Old and in use', one: 'old and in use', many: 'old and in use' },
];
const COLS: readonly Col[] = [
  { id: 'what', w: 'minmax(260px, 1.5fr)' },
  { id: 'where', w: 'minmax(150px, .6fr)', from: 'l' },
  { id: 'acts', w: 'minmax(150px, max-content)', end: true },
];
/** What a row leaves with: long enough to be seen going. */
const GOING = 170;
const idOf = (g: GoneLine) => `${g.path}\n${g.kind}\n${g.line}`;

/** Its own words, with the part that says the day in the ink for what is late. */
function Said({ g }: { g: GoneLine }) {
  const at = g.said ? g.words.toLowerCase().indexOf(g.said.toLowerCase()) : -1;
  if (at < 0) return g.words;
  return <>{g.words.slice(0, at)}<span data-tone="late">{g.words.slice(at, at + g.said!.length)}</span>{g.words.slice(at + g.said!.length)}</>;
}

interface Act {
  key: string;
  label: string;
  main?: boolean;
  /** A menu hung on what was pressed. */
  menu?: () => MenuItem[];
  run?(): void;
}

export function GoneBySheet({ tab, focused }: SheetProps) {
  const canEdit = useApp((s) => s.canEdit);
  const [all, setAll] = useState<GoneLine[] | null>(null);
  const [wrong, setWrong] = useState('');
  const [going, setGoing] = useState('');
  const [only, setOnly] = useState('');
  const root = useRef<HTMLDivElement>(null);

  const load = useCallback(() => window.nv.days.gone().then((of) => (setAll(of), setWrong(''), goneByIs(of.length)), (e) => setWrong(errorMessage(e))), []);
  // Again when a note is saved: one changed beside this sheet leaves the list by itself.
  const notes = useApp((s) => s.notes);
  useEffect(() => void load(), [load, notes]);

  const kinds = useMemo(() => KINDS.map((k) => ({ ...k, of: (all ?? []).filter((g) => g.kind === k.id) })).filter((k) => k.of.length), [all]);
  const at = kinds.some((k) => k.id === only) ? only : '';
  const sums: Sum<string>[] = kinds.map((k) => ({ id: k.id, n: k.of.length, label: k.of.length === 1 ? k.one : k.many }));
  const shown = useMemo(() => kinds.filter((k) => !at || k.id === at), [kinds, at]);
  const [most, more] = useMore(shown.reduce((n, k) => n + k.of.length, 0), at);

  // ── Doing it ──
  const next = useRef(-1);
  const rows = () => [...(root.current?.querySelectorAll<HTMLElement>('.d-row[data-id] > .d-row-main') ?? [])];
  useEffect(() => {
    if (next.current < 0) return;
    const list = rows();
    if (keysFree(root.current)) list[Math.min(next.current, list.length - 1)]?.focus();
    next.current = -1;
  }, [all]);
  const last = useRef<(() => void) | undefined>(undefined);
  const run = async (g: GoneLine, job: () => Promise<Did | Undo>) => {
    if (going) return;
    next.current = rows().findIndex((r) => r.closest<HTMLElement>('.d-row')?.dataset.id === idOf(g));
    setGoing(idOf(g));
    try {
      const [did] = await Promise.all([job(), new Promise((r) => setTimeout(r, GOING))]);
      if (typeof did === 'function') last.current = did;
      else {
        const undo = () => void did.undo().then(load, showError);
        last.current = undo;
        toast(did.words, { label: 'Undo', run: undo });
      }
    } catch (e) {
      showError(e);
    }
    await load();
    setGoing('');
  };
  const open = (g: GoneLine, where: 'beside' | 'tab' = 'beside') => A.openPath(g.path, { where, ...(g.line >= 0 && { line: g.line }) });

  const actsFor = (g: GoneLine): Act[] => {
    const aside: Act = { key: 'N', label: 'Not this', run: () => void run(g, () => putAside(g, 'never')) };
    const change: Act = { key: 'C', label: g.kind === 'check' ? 'Open it' : 'Change it', run: () => open(g) };
    if (g.kind === 'check')
      return [
        change,
        { key: 'O', label: 'It’s out of date', run: () => void run(g, () => outOfDate(g.path)) },
        { key: 'W', label: 'Change when', menu: () => lengths(g.path) },
        { key: 'T', label: 'Still right', main: true, run: () => void run(g, () => checkAgain(g.path)) },
      ].filter((a) => a.key !== 'O' || !g.why.startsWith('You said'));
    const still: Act = { key: 'T', label: 'Still true', run: () => void run(g, () => putAside(g, 'rest')) };
    if (g.kind === 'old') return [aside, change, { ...still, main: true }];
    return [
      aside,
      change,
      still,
      { key: 'S', label: g.kind === 'until' ? 'Until another day' : 'Still to come', menu: () => newDays((iso) => void run(g, () => moveTo(g, iso))) },
      { key: 'H', label: g.kind === 'until' ? 'It’s over' : 'It happened', main: true, run: () => void run(g, () => happened(g)) },
    ];
  };
  const writes = (a: Act) => a.key !== 'C' && a.key !== 'N' && !(a.key === 'T' && a.label === 'Still true');
  const press = (a: Act, on: Element) => (a.menu ? openMenu(on as HTMLElement, a.menu()) : a.run?.());

  const undoKey = useUndoKey(focused, () => last.current?.());
  const onKeyDown = (e: KeyboardEvent) => {
    undoKey(e);
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    const row = (e.target as HTMLElement).closest<HTMLElement>('.d-row[data-id]');
    const g = row && all?.find((x) => idOf(x) === row.dataset.id);
    const a = g && actsFor(g).find((x) => x.key.toLowerCase() === e.key.toLowerCase());
    if (!a || (writes(a) && !canEdit)) return;
    e.preventDefault();
    press(a, row!.querySelector('.d-row-main') ?? row!);
  };

  const first = kinds[0]?.of[0];
  useEffect(() => {
    if (all) setBare(tab.id, !all.length);
    if (focused) setGlance(tab.id, first ? { path: first.path, line: Math.max(0, first.line) } : null);
  }, [tab.id, focused, all === null, first?.path, first?.line]); // eslint-disable-line react-hooks/exhaustive-deps

  let left = most;
  return (
    <SheetPage tab={tab} room="wide" className="x-days-gone" title="Gone by" lede={all?.length ? `${some(all.length, 'line in your notes is', 'lines in your notes are', true)} probably no longer true. Say what became of ${all.length === 1 ? 'it' : 'each'}, and the note says so too.` : undefined}>
      {wrong ? (
        <None title="Your notes can’t be looked over just now." act={<Btn onClick={() => void load()}>Try again</Btn>}>{wrong}</None>
      ) : !all ? (
        <Wait name="Looking over your notes" />
      ) : !all.length ? (
        <>
          <None title="Nothing has gone by.">When a line says something will happen on a day, or holds until one, and that day passes, it waits here for you.</None>
          <Part name="How it goes, on three made-up lines">
            <div className="x-new-try"><DaysTry /></div>
          </Part>
        </>
      ) : (
        <div ref={root} onKeyDown={onKeyDown}>
          {kinds.length > 1 && <Tally name="What was found" value={at} onChange={(id) => setOnly(at === id ? '' : id)} of={sums} />}
          {shown.map((k) => {
            const of = k.of.slice(0, Math.max(0, left));
            left -= of.length;
            return !!of.length && (
              <Part key={k.id} name={k.name} count={k.of.length}>
                <Ledger name={k.name} cols={COLS} bare>
                  {of.map((g) => {
                    const id = idOf(g);
                    const acts = actsFor(g);
                    const folder = g.path.split('/').slice(0, -1).join(' / ');
                    return (
                      <Row
                        key={id}
                        data={{ 'data-id': id, 'data-going': going === id ? '' : undefined }}
                        name={<Said g={g} />}
                        say={`${g.why}${g.more ? ` ${some(g.more, 'other line', 'other lines', true)} like it in this note.` : ''}`}
                        facts={g.kind !== 'check' && <span data-below="l">{called(g.title)}</span>}
                        title={g.path}
                        onOpen={(e) => open(g, e.ctrlKey || e.metaKey ? 'tab' : 'beside')}
                        onNear={() => setGlance(tab.id, { path: g.path, line: Math.max(0, g.line) })}
                        cells={
                          <>
                            <Cell from="l" stack>{g.kind !== 'check' && <span>{called(g.title)}</span>}<small>{folder || 'Not in a folder'}</small></Cell>
                            <Cell end>
                              <span className="x-days-acts">
                                {acts.map((a) => (
                                  <Btn key={a.key} kind={a.main ? undefined : 'quiet'} data-wide={a.key === 'N' || a.key === 'C' || undefined} disabled={writes(a) && !canEdit} aria-haspopup={a.menu && 'menu'} onClick={(e) => press(a, e.currentTarget)}>{a.label}</Btn>
                                ))}
                              </span>
                            </Cell>
                          </>
                        }
                        menu={() => [
                          { label: 'Open it in a new tab', icon: 'newTab', run: () => open(g, 'tab') },
                          { separator: true },
                          ...acts.toReversed().map((a): MenuItem => ({ label: a.label, hotkey: a.key, disabled: writes(a) && !canEdit, ...(a.menu ? { submenu: a.menu() } : { run: a.run }) })),
                        ]}
                      />
                    );
                  })}
                </Ledger>
              </Part>
            );
          })}
          {more}
          <Keys of={[['↑ ↓', 'move'], ['H', 'it happened'], ['S', 'still to come'], ['T', 'still true'], ['C', 'change it'], ['N', 'not this'], ['Ctrl+Z', 'undo']]} />
        </div>
      )}
    </SheetPage>
  );
}
