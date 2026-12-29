// What is worth a look before a page goes: the hard part said first, what its reader will ask. All of it is seen at once
// with no AI; one press has the AI read it as they will. The same list stands beside a note and under a letter.

import { useEffect, useMemo, useRef, useState } from 'react';
import { asksOf, type Asked } from '../../../../shared/before/asks';
import { changed } from '../../../../shared/before/change';
import { putAfter } from '../../../../shared/before/closer';
import { alone, hardest, putFirst, readied, type Hard } from '../../../../shared/before/hard';
import { goesWith, type Cut } from '../../../../shared/before/shorter';
import { readPage, type Page, type Said } from '../../../../shared/before/read';
import type { BeforeAsk, BeforeCloser, BeforeKnows } from '../../../../shared/before/types';
import { plainDay } from '../../../../shared/hub';
import { firstName } from '../../../../shared/letters';
import { midDay, quote } from '../../../../shared/noticed/say';
import { nameInLine } from '../../../../shared/notes-list';
import { plural } from '../../../../shared/words';
import { Btn, Part, Word } from '../../desk/kit/parts';
import { askedToStop } from '../../lib/errors';
import * as A from '../../state/actions';
import { aiReadyOrSay } from '../../components/AiSetup';
import { useAi } from '../../state/ai';
import { showError, toast } from '../../state/store';
import type { On } from './on';
import { Short, type Shorter } from './Short';
import { closeBefore } from './open';
import { useMyWay } from '../voice/Put';

/** What the notes know of it, asked again once the words have been still a moment. */
export function useKnows(on: On | null, who: string | null | undefined): BeforeKnows | null {
  const [got, setGot] = useState<BeforeKnows | null>(null);
  const text = on?.text;
  const had = useRef(false);
  useEffect(() => {
    if (!on) return;
    let live = true;
    const t = setTimeout(() => void window.nv.before.know({ path: on.path, title: on.title, text: on.text, who }).then((k) => live && k && ((had.current = true), setGot(k)), showError), had.current ? 500 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the words are what it is asked of
  }, [on?.path, text, who]);
  return got;
}

const COMES: Record<Hard['is'], string> = { ask: 'What you ask for', no: 'The no', late: 'The delay', price: 'The price', need: 'What they most need to see' };

export function Finds({ on, knows, near, short, setShort }: { on: On; knows: BeforeKnows; /** Shows where in the page a line is; null: nowhere. */ near(s: Said | null): void; short: Shorter | null; setShort(next: Shorter | null): void }) {
  const ai = useAi();
  const page = useMemo(() => readPage(on.text), [on.text]);
  const [closer, setCloser] = useState<BeforeCloser | null>(null);
  const [reading, setReading] = useState<'closer' | 'shorter' | null>(null);
  useEffect(() => () => void window.nv.before.stop().catch(() => undefined), []);
  const at = (key: string): Said | undefined => page.says.find((s) => s.key === key);
  const named = closer?.first ? at(closer.first) : undefined;
  const hard = useMemo(() => hardest(page, knows.today) ?? (named && named.after >= 60 ? readied(page, named, 'need') : null), [page, knows.today, named]);
  const asks = useMemo(() => asksOf(page, knows), [page, knows]);
  // Asked by the reader first; what the page itself shows after it.
  const theirs = (closer?.asks ?? []).flatMap((a) => { const s = at(a.at); return s ? [{ ...a, s }] : []; });
  const [all, setAll] = useState(false);
  const room = Math.max(theirs.length ? 1 : 3, 3 - theirs.length);
  const shown = all ? asks : asks.slice(0, room);
  const who = knows.reader ? firstName(knows.reader) : null;
  const way = useMyWay({ text: on.text, of: on.path || undefined, can: on.canEdit, kind: 'quiet', change: on.change });

  const ask = <T,>(is: 'closer' | 'shorter', then: (got: T) => void): void => {
    if (!aiReadyOrSay()) return;
    setReading(is);
    void (window.nv.before[is]({ path: on.path, title: on.title, text: on.text, who: knows.reader }) as Promise<unknown> as Promise<T>).then(then, (e) => askedToStop(e) || showError(e)).finally(() => setReading(null));
  };
  const cut = (cuts: Cut[]): void => {
    // A line or two less is not worth a list of what goes.
    if (goesWith(page, cuts).words > page.words * 0.92) toast(`This ${on.path ? 'page' : 'message'} is about as short as it goes.`);
    else setShort({ cuts, back: new Set() });
  };
  if (short) return <Short on={on} short={short} setShort={setShort} onClose={() => setShort(null)} />;
  return (
    <>
      {hard && <Part name="Say this first"><ul className="x-bf"><First key={hard.says[0].key} on={on} page={page} hard={hard} near={near} /></ul></Part>}
      {(shown.length > 0 || theirs.length > 0) && (
        <Part name={who ? `What ${who} will ask` : 'What they will ask'}>
          <ul className="x-bf">
            {theirs.map((a) => <Theirs key={a.q} on={on} page={page} ask={a} at={a.s} today={knows.today} near={near} />)}
            {shown.map((a) => <Plain key={a.key} on={on} page={page} ask={a} near={near} />)}
          </ul>
          {asks.length > shown.length && <Btn kind="quiet" className="x-bf-more" onClick={() => setAll(true)}>{plural(asks.length - shown.length, 'more', 'more')}</Btn>}
        </Part>
      )}
      {!hard && !shown.length && !theirs.length && (
        <p className="x-bf-none">{closer ? 'Read as they will read it, and nothing is missing.' : 'Nothing stands out: no line they need is buried, and nothing plain is missing.'}</p>
      )}
      {ai && on.text.trim() && (
        <div className="x-bf-ai">
          {reading ? (
            <><p role="status">{reading === 'closer' ? `Reading it as ${who ?? 'they'} will…` : 'Going through it line by line…'}</p><Btn kind="quiet" onClick={() => void window.nv.before.stop().catch(showError)}>Stop</Btn></>
          ) : (
            <>
              <div>
                <Btn onClick={() => ask('closer', setCloser)}>{closer ? 'Look again with AI' : 'Look closer with AI'}</Btn>
                {page.words >= 90 && <Btn kind="quiet" title="Every fact that would go is listed first" onClick={() => ask('shorter', cut)}>Make it half as long</Btn>}
                {/* A message has it beside its other presses. */}
                {on.path && way.press}
              </div>
              {!closer && <p>It reads the {on.path ? 'page' : 'message'} as {who ?? 'its reader'} will, and looks in your notes for what is missing.</p>}
              {on.path && way.asks}
            </>
          )}
        </div>
      )}
    </>
  );
}

function First({ on, page, hard, near }: { on: On; page: Page; hard: Hard; near(s: Said | null): void }) {
  const s = hard.says.at(-1)!;
  const put = (keep: boolean): void => on.change(putFirst(page, hard, keep), keep ? 'Said at the top as well.' : 'Put at the top.');
  return (
    <li onPointerEnter={() => near(s)} onFocus={() => near(s)}>
      <b>{quote(alone(hard.says.map((x) => x.words).join(' ')), 220)}</b>
      <span>{COMES[hard.is]} comes after {plural(s.after, 'word')}.{hard.stands ? '' : ' It leans on what is said before it, so it can’t be put first as it stands.'}</span>
      <div className="x-bf-acts">
        {hard.stands && hard.moves && <Btn kind="main" disabled={!on.canEdit} onClick={() => put(false)}>Put it first</Btn>}
        {hard.stands && <Btn kind={hard.moves ? 'quiet' : 'main'} disabled={!on.canEdit} title="It stays where it is too" onClick={() => put(true)}>Copy it up</Btn>}
        {!hard.stands && <Go on={on} s={s} />}
      </div>
    </li>
  );
}
const Go = ({ on, s }: { on: On; s: Said }) => <Btn kind="quiet" onClick={() => on.go(s)}>Go to it</Btn>;

function Plain({ on, page, ask, near }: { on: On; page: Page; ask: Asked; near(s: Said | null): void }) {
  return (
    <li onPointerEnter={() => near(ask.at)} onFocus={() => near(ask.at)}>
      <b>{ask.asks}</b>
      <span>{ask.why}</span>
      <div className="x-bf-acts">
        {ask.put && <Btn disabled={!on.canEdit} title={ask.put.words.trim()} onClick={() => on.change(changed(page.text, ask.put!), 'Put in.')}>{ask.put.label}</Btn>}
        <Go on={on} s={ask.at} />
      </div>
    </li>
  );
}
function Theirs({ on, page, ask, at, today, near }: { on: On; page: Page; ask: BeforeAsk; at: Said; today: string; near(s: Said | null): void }) {
  const a = ask.answer;
  const open = (): void => (closeBefore(), A.openAtLine(a!.path, a!.line));
  return (
    <li onPointerEnter={() => near(at)} onFocus={() => near(at)}>
      <b>{ask.q}</b>
      {a ? <span>{quote(a.words, 240)} <Word onClick={open} title="Open it there">{nameInLine(a.title)}</Word>, {midDay(plainDay(a.day, today))}</span> : <span>It’s not in your notes.</span>}
      <div className="x-bf-acts">
        {a && <Btn disabled={!on.canEdit} title={a.put} onClick={() => on.change(changed(page.text, putAfter(page, at, a.put)), 'The answer is in.')}>Put the answer in</Btn>}
        <Go on={on} s={at} />
      </div>
    </li>
  );
}
