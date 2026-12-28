// Send it, and get it back, to try on a few made-up lines: their page on the left, and what they wrote standing in pencil
// on the note at the right, to keep or rub out. The laying is the real thing (shared/send-lay.ts); nothing is a file here.

import { useState, type CSSProperties, type ReactNode } from 'react';
import { kept, lay, type Pencil } from '../../../../shared/send-lay';
import { gapsOf, readNote, ticksIn, unitPieces, type Unit } from '../../../../shared/send-note';
import type { Answers } from '../../../../shared/send-answers';
import { Btn, Tick } from '../../desk/kit/parts';

const TEXT = 'Move the sink: [ your price ]\nYou could start [ day: when you could start ]\n- [ ] The water can be off';
const NOTE = readNote(TEXT);
const LINES = NOTE.units;
const blank = { price: '', day: '', off: false };
const [PRICE, DAY] = NOTE.gaps;
const [OFF] = ticksIn(NOTE);

export function SendTry() {
  const [said, setSaid] = useState(blank);
  const [back, setBack] = useState<Answers | null>(null);
  const [text, setText] = useState(TEXT);
  const [rubbed, setRubbed] = useState<string[]>([]);
  const any = !!said.price.trim() || !!said.day || said.off;

  const send = (): void => {
    setBack({
      id: '', to: '', name: 'Sam Whitlock', at: '', words: {}, remarks: {},
      gaps: { ...(said.price.trim() ? { [PRICE.id]: said.price } : {}), ...(said.day ? { [DAY.id]: said.day } : {}) },
      ticks: said.off ? { [OFF.id]: true } : {},
    });
    setText(TEXT);
    setRubbed([]);
  };
  const again = (): void => {
    setBack(null);
    setSaid(blank);
    setText(TEXT);
  };
  const pencils = back ? lay(NOTE, back, text).pencils.filter((p) => p.state === 'waiting' && !rubbed.includes(p.key)) : [];

  const field = (id: string): ReactNode =>
    id === PRICE.id ? (
      <input type="text" value={said.price} placeholder="your price" aria-label="Your price" maxLength={24} onChange={(e) => setSaid({ ...said, price: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && any && send()} />
    ) : (
      <input type="date" value={said.day} aria-label="When you could start" onChange={(e) => setSaid({ ...said, day: e.target.value })} />
    );

  return (
    <div className="x-send-try">
      <section aria-label="What Sam sees">
        <h4>Sam’s page, in a browser</h4>
        <div className="x-send-page">
          <b>Kitchen quote</b>
          {LINES.map((u) => (
            <p key={u.id} data-tick={u.tick ? '' : undefined}>
              {u.tick && <Tick on={said.off} name="The water can be off" onChange={(off) => setSaid({ ...said, off })} />}
              {unitPieces(NOTE, u).map((p, i) => (p.gap ? <span key={i}>{field(p.gap)}</span> : p.text))}
            </p>
          ))}
        </div>
        <Btn kind={back ? undefined : 'main'} disabled={!any} onClick={send}>{back ? 'Send it back again' : 'Send it back'}</Btn>
      </section>
      <section aria-label="Your note">
        <h4>Your note</h4>
        <div className="x-send-page" data-note="">
          <b>Kitchen quote</b>
          {text.split('\n').map((line, n) => <Written key={n} u={LINES[n]} line={line} start={text.split('\n').slice(0, n).join('\n').length + (n ? 1 : 0)} pencils={pencils} />)}
        </div>
        <div className="x-send-try-acts" role="status">
          {!back ? <p>Nothing is back yet.</p> : pencils.length ? (
            <>
              <p>From Sam Whitlock (by file), in pencil.</p>
              <Btn kind="quiet" onClick={() => setRubbed(pencils.map((p) => p.key))}>Rub out</Btn>
              <Btn kind="main" onClick={() => setText(kept(text, pencils))}>Keep</Btn>
            </>
          ) : (
            <>
              <p>{rubbed.length ? 'Rubbed out. The note is as it was.' : 'Kept, as plain words in your note.'}</p>
              <Btn kind="quiet" onClick={again}>Start again</Btn>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

/** A line of the note as it stands, the answers waiting on it in pencil. */
function Written({ u, line, start, pencils }: { u: Unit; line: string; start: number; pencils: Pencil[] }) {
  const tick = pencils.find((p) => p.key === u.tick?.id);
  const mine = pencils.filter((p) => p.what === 'gap' && p.from >= start && p.to <= start + line.length);
  const lead = u.tick ? line.indexOf('] ') + 2 : 0;
  const out: ReactNode[] = [];
  let at = lead;
  for (const p of mine) {
    out.push(line.slice(at, p.from - start), <Mark key={p.key} p={p} pencils={pencils} />);
    at = p.to - start;
  }
  // A gap nobody has written in is said as Reading says it.
  const open = gapsOf(NOTE, u.id).some((g) => line.includes(TEXT.slice(g.from, g.to)) && !mine.some((p) => p.key === g.id));
  const rest = line.slice(at);
  const ask = open ? rest.indexOf('[ ') : -1;
  out.push(...(ask < 0 ? [rest] : [rest.slice(0, ask), <span key="ask" className="x-send-ask">{rest.slice(ask + 2, rest.lastIndexOf(' ]')).replace(/^day: /, '')}</span>, rest.slice(rest.lastIndexOf(' ]') + 2)]));
  return (
    <p data-tick={u.tick ? '' : undefined}>
      {u.tick && <Tick on={/\[x\]/.test(line)} name="The water can be off" disabled />}
      {out}
      {tick && <Mark p={tick} pencils={pencils} />}
    </p>
  );
}

/** One after another, as they would be read. */
const Mark = ({ p, pencils }: { p: Pencil; pencils: Pencil[] }) => <mark style={{ '--n': pencils.indexOf(p) } as CSSProperties}>{p.says}</mark>;
