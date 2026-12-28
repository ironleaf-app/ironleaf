// The names, days and amounts in a meeting's notes, to look over against what was said: each with the words it came from
// and the moment to hear, the doubtful ones first. Right with a tick, or changed wherever the notes and the email say it.

import { useMemo, useState } from 'react';
import { checksIn, dayLike, putRight, type Check } from '../../../../../shared/meeting-check';
import type { Said } from '../../../../../shared/meeting-job';
import { applyCorrection, isPersonName, type UncertainWord } from '../../../../../shared/meeting-words';
import { stamp } from '../../../../../shared/recorder';
import { openMenu } from '../../../components/Menu';
import { isEnterKey } from '../../../lib/enterKey';
import { docs } from '../../../state/docs';
import { changeJob, useMeetingJob } from '../../../state/meetingJob';
import { usePerson } from '../../../state/person';
import { showError, toast } from '../../../state/store';
import { forgetFix, rememberFix, skipMinutesCheck, transcriptFingerprint } from '../../../state/wordFixes';
import { Btn, Slip, Tick } from '../../kit/parts';
import { dayMenu } from '../projects/edit';
import { put, type MeetingNote } from './note';
import { play } from './sound';

export interface Doubt extends UncertainWord {
  part: number;
}

/** One thing to look at: from the notes, or a word the recording may have misheard. */
export interface Look {
  id: string;
  value: string;
  why: string | null;
  aside?: string;
  line: string;
  said: Said | null;
  check?: Check;
  doubt?: Doubt;
}

const key = (path: string) => `nv:meeting-right:${path}`;
function ticked(path: string): string[] {
  try {
    return (localStorage.getItem(key(path)) ?? '').split('\n').filter(Boolean);
  } catch {
    return [];
  }
}

const heardWhy = (u: UncertainWord) => (u.reason === 'spelt-two-ways' ? `Spelt ${u.spellings.join(' and ')}.` : u.reason === 'close-to-known' && u.known ? `Close to ${u.known}.` : u.count === 1 ? 'Said once.' : `Said ${u.count} times.`);

export interface Looks {
  all: Look[];
  /** The ones nobody has said are right. */
  open: Look[];
  /** The ones that want a look, still open. */
  doubtful: Look[];
  isRight(l: Look): boolean;
  tick(l: Look, on: boolean): void;
  allRight(): void;
}

export function useLooks(m: MeetingNote, doubts: readonly Doubt[]): Looks {
  const me = usePerson();
  const { path, rec, parts, about, text, written } = m;
  const [right, setRight] = useState(() => ({ path, ids: ticked(path) }));
  if (right.path !== path) setRight({ path, ids: ticked(path) });
  const checks = useMemo(() => {
    const heard = parts.flatMap((p, part) => p.lines.map((l) => ({ text: l.text, at: l.at, part })));
    if (!written || !heard.length) return [];
    const there = [...rec.people, ...parts.flatMap((p) => Object.values(p.names))];
    return checksIn(text, heard, { date: rec.dated ? rec.date : '', title: rec.title, there, people: about?.known ?? about?.people ?? [], me: about?.me ?? me });
  }, [written, text, parts, rec, about, me]);
  const all = useMemo((): Look[] => {
    const words = doubts.map((u): Look => ({ id: `word:${u.part}:${u.display}`, value: u.display, why: heardWhy(u), line: '', said: { quote: u.spots[0].context, at: Math.max(0, u.spots[0].at - 1), part: u.part }, doubt: u }));
    const its = checks.map((c): Look => ({ id: `${c.id}=${c.forms.join('/')}`, value: c.value, why: c.doubt, aside: c.aside, line: c.line, said: c.said, check: c }));
    return [...its.filter((l) => l.why), ...words, ...its.filter((l) => !l.why)];
  }, [checks, doubts]);
  const isRight = (l: Look) => right.ids.includes(l.id);
  const keep = (ids: string[]) => {
    setRight({ path, ids });
    try {
      localStorage.setItem(key(path), ids.slice(-200).join('\n'));
    } catch {
      // Remembering a tick is a convenience only.
    }
  };
  const open = all.filter((l) => !isRight(l));
  return {
    all,
    open,
    doubtful: open.filter((l) => l.why),
    isRight,
    tick: (l, on) => keep(on ? [...right.ids, l.id] : right.ids.filter((id) => id !== l.id)),
    allRight: () => {
      keep([...new Set([...right.ids, ...all.map((l) => l.id)])]);
      if (doubts.length) skipMinutesCheck(path, transcriptFingerprint(parts));
    },
  };
}

/** Puts one right in the notes, and in the email and the project's changes that say the same. */
async function putItRight(m: MeetingNote, job: ReturnType<typeof useMeetingJob>['job'], l: Look, to: string): Promise<void> {
  if (l.doubt) {
    const project = m.about?.projects[0]?.path ?? null;
    const { spellings } = l.doubt;
    const r = applyCorrection(await docs.readThrough(m.path), spellings, to);
    if (!r.count) return toast('Nothing to fix.');
    const person = isPersonName(to);
    await put(m.path, r.text, `Fixed ${r.count === 1 ? 'it' : `${r.count} places`}, and it will be right next time.`, () => void forgetFix(project, spellings, to, person).catch(() => undefined));
    return void (await rememberFix(project, spellings, to, person).catch(() => undefined));
  }
  const c = l.check!;
  const r = putRight(await docs.readThrough(m.path), c, to);
  if (!r.count) return toast('The notes don’t say it that way any more.');
  if (job && !job.kept) {
    const fix = (words: string) => putRight(words, c, to).text;
    if (fix(job.opening) !== job.opening) changeJob(m.path, { opening: fix(job.opening) });
    if (job.letter) changeJob(m.path, { letter: { subject: fix(job.letter.subject), text: fix(job.letter.text) } });
    for (const x of job.changes) {
      if (c.kind === 'day' && x.to === c.iso) changeJob(m.path, { id: x.id, to });
      else if (x.kind === 'risk' && fix(x.what) !== x.what) changeJob(m.path, { id: x.id, what: fix(x.what) });
      else if (x.kind === 'update' && fix(x.to) !== x.to) changeJob(m.path, { id: x.id, to: fix(x.to) });
    }
  }
  await put(m.path, r.text, `${l.value} is ${c.kind === 'day' ? dayLike(l.value, to) : to} now${r.count > 1 ? `, in ${r.count} places` : ''}.`);
}

/** The words with the thing to look at picked out. */
function Line({ words, value }: { words: string; value: string }) {
  const at = words.indexOf(value);
  return at < 0 ? words : <>{words.slice(0, at)}<mark>{value}</mark>{words.slice(at + value.length)}</>;
}

function LookRow({ l, m, right, onTick }: { l: Look; m: MeetingNote; right: boolean; onTick(on: boolean): void }) {
  const { job } = useMeetingJob(m.path);
  const [writing, setWriting] = useState<string | null>(null);
  const rel = l.said ? (m.parts[l.said.part]?.rel ?? null) : null;
  const go = (to: string) => {
    setWriting(null);
    if (to && to !== l.value) void putItRight(m, job, l, to).catch(showError);
  };
  const change = (at: HTMLElement) => {
    if (l.check?.kind === 'day' && l.check.iso) return openMenu(at, dayMenu({ today: m.today, had: '', set: (iso) => iso && go(iso), canEdit: m.canEdit }));
    setWriting(l.doubt?.known ?? l.value);
  };
  return (
    <li className="pa-look" data-right={right || undefined} data-why={(!!l.why && !right) || undefined}>
      <Tick on={right} name={`${right ? 'Not checked' : 'It is right'}: ${l.value}`} onChange={onTick} />
      <div>
        <p className="pa-what">
          {writing === null ? <b>{l.value}</b> : (
            <span className="pa-write">
              <input
                className="d-box"
                autoFocus
                value={writing}
                aria-label={`What ${l.value} should be`}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setWriting(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (isEnterKey(e)) go(writing.replace(/\s+/g, ' ').trim());
                  else if (e.key === 'Escape') setWriting(null);
                }}
              />
              <Btn onClick={() => go(writing.replace(/\s+/g, ' ').trim())}>Put it right</Btn>
              <Btn kind="quiet" onClick={() => setWriting(null)}>Cancel</Btn>
            </span>
          )}
          {m.canEdit && writing === null && <button type="button" className="g-press" aria-haspopup={l.check?.kind === 'day' && l.check.iso ? 'menu' : undefined} onClick={(e) => change(e.currentTarget)}>Change</button>}
        </p>
        {(l.why || l.aside) && <p className="pa-why">{l.why ?? `${l.aside}.`}</p>}
        {l.line && <p className="pa-line"><Line words={l.line} value={l.value} /></p>}
        {l.said && (
          <p className="pa-said">
            <q>{l.said.quote}</q>
            {l.said.at !== null && (rel ? <>{' '}<button type="button" className="d-link" title="Hear it" onClick={() => play(rel, l.said!.at!)}>{stamp(l.said.at)}</button></> : <>{' '}<span>{stamp(l.said.at)}</span></>)}
          </p>
        )}
      </div>
    </li>
  );
}

/** How many are shown before the rest are asked for: every doubtful one, and a few more. */
const FIRST = 4;

export function LookList({ m, looks, whole }: { m: MeetingNote; looks: Looks; whole?: boolean }) {
  const [more, setMore] = useState(false);
  // Ticked ones stay where they are while the list is up.
  const first = Math.max(FIRST, looks.all.filter((l) => l.why).length);
  const shown = whole || more || looks.all.length <= first + 1 ? looks.all : looks.all.slice(0, first);
  return (
    <>
      <ul className="pa-changes">{shown.map((l) => <LookRow key={l.id} l={l} m={m} right={looks.isRight(l)} onTick={(on) => looks.tick(l, on)} />)}</ul>
      {shown.length < looks.all.length && <button type="button" className="d-link pa-more" onClick={() => setMore(true)}>Show the other {looks.all.length - shown.length}, all heard as they are written</button>}
    </>
  );
}

const count = (n: number) => (n === 1 ? 'One thing' : `${n} things`);
export const lookWords = ({ all, open, doubtful }: Looks): string => (!open.length ? 'All checked.' : doubtful.length ? `${count(doubtful.length)} may be wrong.` : `${all.length - open.length ? `${all.length - open.length} of ${all.length} checked.` : 'All were heard as they are written.'}`);

/** The list where a meeting's changes wait for their Keep. */
export function CheckThese({ m, looks }: { m: MeetingNote; looks: Looks }) {
  if (!looks.all.length) return null;
  return (
    <section className="pa-part">
      <header>
        <h2 className="d-sub">Check these</h2>
        <span className="pa-count">{lookWords(looks)}</span>
        {looks.open.length > 0 && <button type="button" className="pp-change" onClick={looks.allRight}>They are all right</button>}
      </header>
      <LookList m={m} looks={looks} />
    </section>
  );
}

/** The same list on a slip, for a meeting kept already or written up by hand. */
export function CheckSlip({ m, looks, onClose }: { m: MeetingNote; looks: Looks; onClose(): void }) {
  return (
    <Slip wide name="Names, days and amounts" onClose={onClose}>
      <div className="d-slip-in">
        <h2>Names, days and amounts</h2>
        <p className="d-slip-say">{looks.all.length ? `${lookWords(looks)} Each is beside the words it came from. A change is made wherever the notes say it.` : 'There is nothing to check: the notes say no names, days or amounts that were in the recording.'}</p>
        <LookList m={m} looks={looks} whole />
        <div className="d-slip-acts">
          {looks.open.length > 0 && <Btn kind="quiet" onClick={() => (looks.allRight(), onClose())}>They are all right</Btn>}
          <Btn kind="main" onClick={onClose}>Done</Btn>
        </div>
      </div>
    </Slip>
  );
}
