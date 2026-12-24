// Puzzles: the ones kept and how quickly they are solved, and the slip one is made on. A crossword comes from your
// answers and clues, a sudoku at a difficulty, a word search from your words, a daily word from a few marked guesses.

import { useState } from 'react';
import type { EditionView } from '../../../../../../main/publications';
import { kindInfo, shortDate } from '../../../../../../shared/publications';
import { answersText, readSolveTime, solveTimeWords, type Puzzle } from '../../../../../../shared/puzzles';
import { plural } from '../../../../../../shared/words';
import * as A from '../../../../state/actions';
import { showError, useApp } from '../../../../state/store';
import { openRecordForm, valueWords } from '../../../../views/modules/RecordForm';
import { Btn, Field, None, Part, PickOne, Row, Rows, Slip, Tick } from '../../../kit/parts';
import { startHere } from '../ph';
import { act, keepPiece, todayIso, type Cur } from './pub';

type Kind = Puzzle['kind'];

/** A puzzle's squares. `filled`: with its answers in. */
function Squares({ p, filled }: { p: Puzzle; filled: boolean }) {
  if (p.kind === 'crossword') {
    const nums = new Map([...p.across, ...p.down].map((e) => [`${e.row},${e.col}`, e.n]));
    return (
      <div className="ph-squares" style={{ '--n': p.width } as React.CSSProperties} role="img" aria-label={`A ${p.width} by ${p.height} crossword`}>
        {p.grid.flatMap((row, r) => [...row].map((ch, c) => (
          <i key={`${r},${c}`} data-shut={ch === '#' || undefined}>
            {nums.has(`${r},${c}`) && <small>{nums.get(`${r},${c}`)}</small>}
            {filled && ch !== '#' && ch}
          </i>
        )))}
      </div>
    );
  }
  if (p.kind === 'sudoku')
    return (
      <div className="ph-squares" data-nine style={{ '--n': 9 } as React.CSSProperties} role="img" aria-label="A sudoku grid">
        {[...(filled ? p.solution : p.grid)].map((ch, i) => <i key={i} data-found={(filled && p.grid[i] === '.') || undefined}>{ch === '.' ? '' : ch}</i>)}
      </div>
    );
  if (p.kind === 'wordsearch') {
    const hit = new Set(filled ? p.words.flatMap((w) => [...w.word].map((_, i) => `${w.row + w.dr * i},${w.col + w.dc * i}`)) : []);
    return (
      <div className="ph-squares" data-open style={{ '--n': p.size } as React.CSSProperties} role="img" aria-label={`A ${p.size} by ${p.size} word search`}>
        {p.rows.flatMap((row, r) => [...row].map((ch, c) => <i key={`${r},${c}`} data-found={hit.has(`${r},${c}`) || undefined}>{ch}</i>))}
      </div>
    );
  }
  return (
    <div className="ph-squares" style={{ '--n': p.length } as React.CSSProperties} role="img" aria-label="A daily word">
      {p.guesses.flatMap((g, k) => [...g.word].map((ch, i) => <i key={`${k},${i}`} data-mark={g.marks[i]}>{ch}</i>))}
      {[...p.answer].map((ch, i) => <i key={i} data-found={filled || undefined}>{filled ? ch : ''}</i>)}
    </div>
  );
}

function PuzzleView({ p, filled }: { p: Puzzle; filled: boolean }) {
  return (
    <div className="ph-puzzle">
      <Squares p={p} filled={filled} />
      {p.kind === 'crossword' && ([['Across', p.across], ['Down', p.down]] as const).map(([name, clues]) => (
        <div key={name}>
          <b>{name}</b>
          <ol>{clues.map((e) => <li key={e.n}><i>{e.n}</i> {e.clue} ({e.enumeration})</li>)}</ol>
        </div>
      ))}
      {p.kind === 'wordsearch' && <p>{p.words.map((w) => w.words).join(', ')}</p>}
    </div>
  );
}

const KINDS: { id: Kind; label: string; line: string }[] = [
  { id: 'crossword', label: 'Crossword', line: 'From your answers and clues, joined where they share a letter.' },
  { id: 'sudoku', label: 'Sudoku', line: 'Always exactly one answer, checked by solving it.' },
  { id: 'wordsearch', label: 'Word search', line: 'Your words, hidden in a square of letters.' },
  { id: 'dailyword', label: 'Daily word', line: 'A word to find from a few guesses already marked.' },
];

/** `into`: the edition being worked on, which a kept puzzle can go straight into. */
export function PuzzleMaker({ cur, section, into, onClose }: { cur: Cur; section?: string; into?: EditionView; onClose(): void }) {
  const canEdit = useApp((s) => s.canEdit);
  const [kind, setKind] = useState<Kind>('crossword');
  const [v, setV] = useState({ title: '', section: section ?? cur.pub.sections.find((s) => /puzzle|fun|game/i.test(s.name))?.name ?? cur.pub.sections.at(-1)?.name ?? '', clues: '', words: '', answer: '', difficulty: 'medium', ways: 'easy' });
  const [made, setMade] = useState<{ puzzle: Puzzle; problems: string[]; words: string } | null>(null);
  const [answers, setAnswers] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<typeof v>) => setV((x) => ({ ...x, ...patch }));
  const make = async () => {
    setBusy(true);
    await window.nv.pub.makePuzzle({ ...v, kind, words: v.words.split(/[\n,;]+/).map((w) => w.trim()).filter(Boolean) }).then(setMade, showError);
    setBusy(false);
  };
  const keep = async (edition?: EditionView) => {
    if (!made) return;
    if (await keepPiece(cur, { kind, headline: v.title || (kindInfo(kind)?.name ?? 'Puzzle'), section: v.section, puzzle: made.puzzle }, edition)) onClose();
  };
  const sound = made && !made.problems.length;
  return (
    <Slip wide name="Make a puzzle" onClose={onClose}>
      <form className="d-slip-in" onSubmit={(e) => { e.preventDefault(); void make(); }}>
        <h2>Make a puzzle</h2>
        <PickOne name="Kind of puzzle" value={kind} onChange={(k) => { setKind(k); setMade(null); }} of={KINDS} />
        <p className="d-slip-say">{KINDS.find((k) => k.id === kind)!.line}</p>
        <div className="d-form">
          {kind === 'crossword' && (
            <label className="d-field" data-wide>
              <span>Answers and clues, one to a line</span>
              <textarea className="d-box" rows={7} ref={startHere} value={v.clues} onChange={(e) => set({ clues: e.target.value })} placeholder={'HARBOUR: Where the boats come in\nLIGHTHOUSE: It keeps ships off the rocks\nGULL: Noisy seabird after your chips'} spellCheck={false} />
            </label>
          )}
          {(kind === 'wordsearch' || kind === 'dailyword') && (
            <label className="d-field" data-wide>
              <span>{kind === 'wordsearch' ? 'Words to hide' : 'Words to choose from, or nothing for everyday ones'}</span>
              <textarea className="d-box" rows={3} value={v.words} onChange={(e) => set({ words: e.target.value })} placeholder={kind === 'wordsearch' ? 'harbour, lighthouse, gull, ferry, anchor, tide' : undefined} />
            </label>
          )}
          {kind === 'sudoku' && <Field name="How hard"><select className="d-box" value={v.difficulty} onChange={(e) => set({ difficulty: e.target.value })}><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></Field>}
          {kind === 'wordsearch' && <Field name="Which way the words run"><select className="d-box" value={v.ways} onChange={(e) => set({ ways: e.target.value })}><option value="easy">Across, down and diagonally</option><option value="hard">Every way, backwards too</option></select></Field>}
          {kind === 'dailyword' && <Field name="The word to find"><input className="d-box" value={v.answer} onChange={(e) => set({ answer: e.target.value })} placeholder="Chosen for you" /></Field>}
          <Field name="Title"><input className="d-box" value={v.title} onChange={(e) => set({ title: e.target.value })} placeholder={kindInfo(kind)?.name} /></Field>
          <Field name="Section"><select className="d-box" value={v.section} onChange={(e) => set({ section: e.target.value })}>{cur.pub.sections.map((s) => <option key={s.name}>{s.name}</option>)}</select></Field>
        </div>
        {made && (
          <div>
            <p className={sound ? 'd-slip-say' : 'd-late'} role="status">{made.words}{sound ? '' : ` ${made.problems.join(' ')}`}</p>
            <PuzzleView p={made.puzzle} filled={answers} />
            {answers && (made.puzzle.kind === 'wordsearch' || made.puzzle.kind === 'dailyword') && <p className="d-slip-say">{answersText(made.puzzle).replace(/\*\*/g, '')}</p>}
            <div className="ph-check"><Tick on={answers} name="Show the answers" onChange={setAnswers} /><span>Show the answers</span></div>
          </div>
        )}
        <div className="d-slip-acts">
          <Btn kind="quiet" onClick={onClose}>Cancel</Btn>
          <Btn type="submit" kind={made ? undefined : 'main'} disabled={busy}>{made ? 'Make another' : 'Make it'}</Btn>
          {made && <Btn kind={into ? undefined : 'main'} disabled={!canEdit || !sound} onClick={() => void keep()}>Keep it</Btn>}
          {made && into && <Btn kind="main" disabled={!canEdit || !sound} onClick={() => void keep(into)}>Keep it in {into.label}</Btn>}
        </div>
      </form>
    </Slip>
  );
}

function recordTime(cur: Cur, path?: string): void {
  const puzzles = cur.items.filter((i) => kindInfo(i.kind)?.puzzle);
  openRecordForm({
    title: 'Record a solve time',
    icon: 'clock',
    ok: 'Record it',
    fields: [
      { key: 'item', label: 'Puzzle', kind: 'choice', options: puzzles.map((p) => p.path), optionLabels: Object.fromEntries(puzzles.map((p) => [p.path, `${p.kindName}: ${p.headline}`])), value: path ?? puzzles[0]?.path, wide: true },
      { key: 'who', label: 'Who', kind: 'text', required: true },
      { key: 'time', label: 'Time', kind: 'text', required: true, placeholder: '12:30', hint: 'Minutes and seconds, or “4 min”.' },
      { key: 'day', label: 'Day', kind: 'date', value: todayIso() },
    ],
    submit: async (v) => {
      if (!readSolveTime(valueWords(v, 'time'))) throw new Error('Write the time like 12:30 or 4 min.');
      const said = await window.nv.pub.solve(valueWords(v, 'item'), { who: valueWords(v, 'who'), time: valueWords(v, 'time'), day: valueWords(v, 'day') });
      await act(async () => said, said);
    },
  });
}

export function Puzzles({ cur }: { cur: Cur }) {
  const canEdit = useApp((s) => s.canEdit);
  const kept = cur.items.filter((i) => kindInfo(i.kind)?.puzzle);
  const { best, people, recent } = cur.board;
  if (!kept.length)
    return <None title="No puzzles yet">A crossword from your own words and clues, a sudoku, a word search or a daily word. Its answers print in the next edition by themselves.</None>;
  return (
    <div className="d-spread ph-beside" data-lead>
      <Part name="Kept" count={kept.length}>
        <Rows name="Puzzles kept">
          {kept.map((p) => (
            <Row
              key={p.path}
              name={p.headline}
              facts={<><span>{p.puzzle ?? p.kindName}</span><span>{p.editions[0] ? `In ${p.editions[0]}` : 'Not in an edition yet'}</span>{p.solves > 0 && <span>{plural(p.solves, 'solve')}</span>}</>}
              aside={p.date ? shortDate(p.date) : undefined}
              onOpen={(e) => A.openPath(p.path, { where: A.whereOf(e) })}
              menu={() => [
                { label: 'Open it', icon: 'notes', run: () => A.openPath(p.path, { where: 'tab' }) },
                { label: 'Record a solve time', icon: 'clock', disabled: !canEdit, run: () => recordTime(cur, p.path) },
                { separator: true },
                { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(p.path) },
              ]}
            />
          ))}
        </Rows>
      </Part>
      <Part name="Solve times" acts={canEdit && <Btn kind="quiet" onClick={() => recordTime(cur)}>Record one</Btn>}>
        {!people.length && <p className="d-said">No times yet. Record one and the quickest for each kind of puzzle shows here.</p>}
        {people.length > 0 && (
          <div className="d-table-box">
            <table className="d-table" aria-label="Solve times">
              <thead><tr><th scope="col">Who</th><th scope="col" data-n>Solved</th>{best.map((b) => <th key={b.kind} scope="col" data-n>{kindInfo(b.kind)?.name}</th>)}</tr></thead>
              <tbody>
                {people.map((p) => (
                  <tr key={p.who}>
                    <td>{p.who}</td>
                    <td data-n>{p.solves}</td>
                    {best.map((b) => <td key={b.kind} data-n>{p.byKind[b.kind] ? <span title={b.who === p.who ? 'The quickest' : undefined}>{b.who === p.who ? <b>{solveTimeWords(p.byKind[b.kind]!.best)}</b> : solveTimeWords(p.byKind[b.kind]!.best)}</span> : ''}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Rows name="Lately">
          {recent.map((r, i) => <Row key={i} name={r.headline} facts={<><span>{r.who}</span><span>{solveTimeWords(r.seconds)}</span></>} aside={r.day ? shortDate(r.day) : undefined} onOpen={(e) => A.openPath(r.item, { where: A.whereOf(e) })} />)}
        </Rows>
      </Part>
    </div>
  );
}
