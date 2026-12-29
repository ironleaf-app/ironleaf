// The slips about a day's tasks (state/taskDialogs.ts says which is out): the jobs found in a note or pasted words, each
// looked over before it is written; planning the day, laid out beside the choosing; and finishing it, so what is left
// has somewhere to go.

import { useEffect, useMemo, useState } from 'react';
import { alikeFrom, alikeSays, inGoodOrder, isHard } from '../../../../shared/ahead';
import { appendUnder } from '../../../../shared/capture';
import { doneToday, planGroups, plannedAlready, planStart, shutdownRows, timeBlocks, type RoutineTask } from '../../../../shared/day-routine';
import { findJobs, jobLine, type FoundJob } from '../../../../shared/find-tasks';
import { addDays, dueDayWords, isoOf } from '../../../../shared/hub';
import { plainLabel } from '../../../../shared/mind-map';
import type { LeftToday } from '../../../../shared/noticed/day/enough';
import type { NextDay } from '../../../../shared/noticed/day/tomorrow';
import { clockAt, inWords, quote, soonIn, upper } from '../../../../shared/noticed/say';
import { isPrivatePath } from '../../../../shared/private';
import { dayLoad, minutesWords } from '../../../../shared/task-plan';
import type { VaultTask } from '../../../../shared/tasks';
import { plural } from '../../../../shared/words';
import { Btn, Field, None, Part, Pick, PickOne, Row, Rows, Tick, Wait, Word } from '../../desk/kit/parts';
import { Ask } from '../../desk/sheets/places/Ask';
import { some } from '../../desk/sheets/today/say';
import { useAhead } from '../../desk/work/ahead';
import { clock, useJobs } from '../../desk/work/jobs';
import * as A from '../../state/actions';
import { docs } from '../../state/docs';
import { showError, toast } from '../../state/store';
import { TomorrowWalk, walkSays } from '../../parts/day/TomorrowWalk';
import { closeTaskDialog, useTaskDialog, type TaskDialog } from '../../state/taskDialogs';
import { taskInfos } from '../plan/plan';
import { aiHere } from '../../state/ai';

type Mine = VaultTask & RoutineTask;
const restOf = (line: string) => line.replace(/^\s*(?:[-*+]|\d{1,9}[.)])\s+\[[^\]]\]\s+/, '');
const wordsOf = (t: RoutineTask, today: string) => plainLabel(t.words).replace(/\s+/g, ' ').replace(/\b\d{4}-\d{2}-\d{2}\b/g, (d) => dueDayWords(d, today)).trim();

/** Your own tasks, by the same reading of whose is whose as Tasks. */
function useMine() {
  const api = useJobs();
  const { data, me, today, reload } = api;
  const mine = useMemo(() => {
    if (!data) return null;
    const infos = taskInfos(data.tasks.map((t) => ({ words: t.words, due: t.due, done: t.done, people: t.people.map((p) => A.titleOf(p)) })), me, today, data.known);
    return data.tasks.filter((_, i) => infos[i].ownership === 'mine') as Mine[];
  }, [data, me, today]);
  return { api, mine, today, reload };
}

// ── Jobs found in words ──

interface Found extends FoundJob {
  id: string;
  keep: boolean;
}

function FindTasks({ of }: { of: Extract<TaskDialog, { kind: 'find' }> }) {
  const [text, setText] = useState(of.text);
  const [found, setFound] = useState<Found[] | null>(null);
  const [asking, setAsking] = useState(false);
  const read = () => setFound(findJobs(text, { date: new Date() }).map((j, i) => ({ ...j, id: `r${i}`, keep: true })));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for the words it opened with
  useEffect(() => void (of.text.trim() && read()), []);
  const set = (id: string, patch: Partial<Found>) => setFound((l) => l!.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  const kept = (found ?? []).filter((f) => f.keep && f.what.trim());
  const where = of.path ? `“${of.title ?? A.titleOf(of.path)}”` : 'today’s note';
  const ask = async () => {
    setAsking(true);
    try {
      const r = await window.nv.meetings.findMore(of.path!, text);
      const more = r.actions.filter((a) => !found?.some((f) => f.what.toLowerCase() === a.what.toLowerCase()));
      const left = r.left?.words ?? '';
      if (r.error || !more.length) toast(r.error || `The assistant found nothing more. ${left}`.trim());
      else if (left) toast(left);
      setFound((l) => [...(l ?? []), ...more.map((a, i) => ({ line: a.line, what: a.what, who: a.who || undefined, due: a.due || undefined, how: 'assistant' as const, id: `ai${Date.now()}${i}`, keep: false }))]);
    } catch (err) {
      showError(err);
    }
    setAsking(false);
  };
  const add = async () => {
    const to = of.path ?? (await window.nv.hub.start(isoOf(Date.now())));
    const now = docs.text(to);
    const next = appendUnder(now ?? (await window.nv.notes.read(to)), kept.map(jobLine), 'Tasks');
    if (now !== undefined) docs.update(to, next, 'find-tasks');
    else await window.nv.notes.write(to, next);
    closeTaskDialog();
    toast(`${plural(kept.length, 'task')} added to “${A.titleOf(to)}”.`, { label: 'Open', run: () => A.openPath(to) });
  };
  const pasted = !of.text.trim();
  if (!found)
    return (
      <Ask onClose={closeTaskDialog} title="Find the tasks in some words" say="Paste an email or some notes. You see what was found before anything is written." ok="Find the tasks" onGo={text.trim() ? read : undefined}>
        <Field name="The words"><textarea className="d-box" rows={8} value={text} onChange={(e) => setText(e.target.value)} /></Field>
      </Ask>
    );
  const askMore = aiHere() && of.path && !isPrivatePath(of.path) && <Btn kind="quiet" disabled={asking} title="What it finds starts without a tick" onClick={() => void ask()}>{asking ? 'Reading' : 'Ask the assistant for more'}</Btn>;
  if (!found.length) return <Ask onClose={closeTaskDialog} title="No tasks in those words" say="It looks for who does what, and when, as in “Mara to send the price list by Friday”. Lines with a box to tick are tasks already." more={askMore || <Btn kind="quiet" onClick={() => setFound(null)}>Change the words</Btn>} />;
  return (
    <Ask onClose={closeTaskDialog}
      wide
      title={`${some(found.length, 'task', 'tasks', true)} in ${of.selection ? 'the words you chose' : pasted ? 'those words' : where}`}
      say="Change anything that is not right, and take the tick off what you do not want."
      ok={kept.length ? `Add ${plural(kept.length, 'task')} to ${of.path ? 'the note' : 'today’s note'}` : 'Add them'}
      onGo={kept.length ? add : undefined}
      more={askMore}
    >
      <ul className="sl-found" aria-label="Tasks found">
        {found.map((f) => (
          <li key={f.id} data-off={!f.keep || undefined}>
            <Tick on={f.keep} name={`Keep “${f.what}”`} onChange={(keep) => set(f.id, { keep })} />
            <input className="d-box" value={f.what} aria-label="The task" title={f.whenWords && `It said ${f.whenWords}`} onChange={(e) => set(f.id, { what: e.target.value })} />
            <input className="d-box" value={f.who ?? ''} placeholder="Who" aria-label="Who does it" onChange={(e) => set(f.id, { who: e.target.value || undefined })} />
            <input className="d-box" type="date" value={f.due ?? ''} aria-label="The day it is due" onChange={(e) => set(f.id, { due: e.target.value || undefined })} />
          </li>
        ))}
      </ul>
    </Ask>
  );
}

// ── Planning the day, and finishing it ──

const HOURS = 'nv:day-hours';
const LENGTHS = [15, 30, 45, 60, 90, 120, 180];
const GROUPS = [['planned', 'Planned for today'], ['due', 'Due today'], ['late', 'Late'], ['someday', 'Someday'], ['undated', 'With no day']] as const;

function PlanDay() {
  const { api, mine, today, reload } = useMine();
  const a = useAhead(api);
  const groups = useMemo(() => mine && planGroups(mine, today), [mine, today]);
  const [chosen, setChosen] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [lengths, setLengths] = useState<ReadonlyMap<string, number>>(new Map());
  const [hours, setHours] = useState(() => Math.min(16, Math.max(1, Number(localStorage.getItem(HOURS)) || 6)));
  const all = groups ? GROUPS.flatMap(([id]) => groups[id]) : [];
  const isOn = (t: Mine) => chosen.get(t.key) ?? plannedAlready(t, today);
  const lengthOf = (t: Mine) => lengths.get(t.key) ?? t.length ?? 0;
  const start = planStart(new Date());
  const minOf = (t: Mine) => lengthOf(t) || (a?.takes.get(t.key)?.min ?? 30);
  const good = a?.good && start < a.good.to ? a.good : null;
  const day = inGoodOrder(all.filter(isOn).map((t) => ({ t, min: minOf(t), hard: isHard(wordsOf(t, today), lengthOf(t)) })), start, good).map((x) => x.t);
  const hard = !!good && day.some((t) => isHard(wordsOf(t, today), lengthOf(t))) && day.length > 1;
  // As many as a day like this has held: what is due today first, then what Ahead puts on today.
  const like = a?.like;
  const best = like?.n && like.n < all.length ? [...new Set([...(groups?.due ?? []).map((t) => t.key), ...a!.laid.days[0].of.map((b) => b.key), ...(groups?.planned ?? []).map((t) => t.key), ...all.map((t) => t.key)])].filter((k) => all.some((t) => t.key === k)).slice(0, like.n) : [];
  const chooseBest = () => setChosen(new Map(all.map((t) => [t.key, best.includes(t.key)])));
  const says = like && <> <span title={alikeFrom(like)}>{alikeSays(like)}</span>{best.length > 0 && !(day.length === best.length && day.every((t) => best.includes(t.key))) && <> <Word onClick={chooseBest}>{best.length === 1 ? 'Choose the one that matters most' : `Choose the ${inWords(best.length)} that matter most`}</Word>.</>}</>;
  const when = hard && <> The hard ones go {good!.words}, when you finish them.</>;
  const blocks = timeBlocks(day.map((t) => ({ key: t.key, text: t.text, minutes: lengthOf(t) || null })), start);
  const load = dayLoad(day.map((t) => (lengthOf(t) ? `⏱ ${lengthOf(t)}m` : '')), hours);
  const hoursPick = <Pick name="How long you have" menu={() => Array.from({ length: 12 }, (_, i) => ({ label: plural(i + 1, 'hour'), checked: hours === i + 1, run: () => (localStorage.setItem(HOURS, String(i + 1)), setHours(i + 1)) }))}>{plural(hours, 'hour')}</Pick>;
  const plan = async () => {
    for (const t of all) {
      const was = !!t.scheduled && t.scheduled <= today && !t.someday;
      let line = t.text;
      if (isOn(t) !== was) line = restOf((await window.nv.tasks.plan(t.path, t.line, line, 'scheduled', isOn(t) ? today : null)).line);
      const long = lengths.get(t.key);
      if (long !== undefined && long !== (t.length ?? 0)) await window.nv.tasks.plan(t.path, t.line, line, 'length', long || null);
    }
    reload();
    closeTaskDialog();
    toast(day.length ? `Your day is planned: ${plural(day.length, 'task')}, about ${minutesWords(load.minutes)}.` : 'Nothing is planned for today.');
  };
  return (
    <Ask onClose={closeTaskDialog}
      wide
      title="Plan my day"
      say={groups && !all.length ? undefined : !day.length ? <>Tick what you will do today.{says}</> : load.tooFull ? <>That is about {minutesWords(load.minutes)}, and you have {hoursPick}. Leave {minutesWords(load.over)} of it for another day.{says}{when}</> : <>{some(day.length, 'task', 'tasks', true)}, about {minutesWords(load.minutes)} of the {hoursPick} you have.{says}{when}</>}
      ok={groups && !all.length ? undefined : 'Plan the day'}
      onGo={day.length || all.some((t) => plannedAlready(t, today)) ? plan : undefined}
    >
      {!groups ? <Wait name="Reading your tasks" /> : !all.length ? <None title="Nothing is open, so the day is clear." /> : (
        <div className="sl-plan">
          <div className="sl-list d-scroll">
            {GROUPS.map(([id, name]) => groups[id].length > 0 && (
              <Part key={id} name={name} count={groups[id].length}>
                <Rows name={name}>
                  {groups[id].map((t) => {
                    const words = wordsOf(t, today);
                    const flip = () => setChosen((m) => new Map(m).set(t.key, !isOn(t)));
                    return (
                      <Row
                        key={t.key}
                        tick={<Tick on={isOn(t)} name={`Today: ${words}`} onChange={flip} />}
                        name={words}
                        onOpen={flip}
                        aside={<Pick name="How long it takes" menu={() => [...LENGTHS.map((m) => ({ label: minutesWords(m), checked: lengthOf(t) === m, run: () => setLengths((l) => new Map(l).set(t.key, m)) })), { label: 'Not said', checked: !lengthOf(t), run: () => setLengths((l) => new Map(l).set(t.key, 0)) }]}>{lengthOf(t) ? minutesWords(lengthOf(t)) : 'How long'}</Pick>}
                      />
                    );
                  })}
                </Rows>
              </Part>
            ))}
          </div>
          {!blocks.length ? <p className="d-said">What you tick is laid out here from {clock(`${Math.floor(start / 60) % 24}:${String(start % 60).padStart(2, '0')}`)}, one after the other.</p> : <ol className="sl-day" aria-label="The day laid out">
            {blocks.map((b) => (
              <li key={b.key} data-over={b.to > start + hours * 60 || undefined} style={{ '--long': Math.max(2, (b.to - b.from) / 15) } as React.CSSProperties}>
                <time>{clock(`${Math.floor(b.from / 60) % 24}:${String(b.from % 60).padStart(2, '0')}`)}</time>
                <span>{wordsOf(day.find((t) => t.key === b.key)!, today)}</span>
              </li>
            ))}
          </ol>}
        </div>
      )}
    </Ask>
  );
}

type Fate = 'done' | 'tomorrow' | 'room' | 'someday' | 'leave';
const FATES: { id: Fate; label: string; title?: string }[] = [{ id: 'done', label: 'Done' }, { id: 'tomorrow', label: 'Tomorrow' }, { id: 'someday', label: 'Someday' }, { id: 'leave', label: 'Leave it' }];

function FinishDay() {
  const { mine, today, reload } = useMine();
  // The list holds still while each line of it is put where it was said to go.
  const [held, setHeld] = useState<{ left: Mine[]; did: number } | null>(null);
  const now = useMemo(() => (mine ? { left: shutdownRows(mine, today), did: doneToday(mine, today).length } : { left: [], did: 0 }), [mine, today]);
  const { left, did } = held ?? now;
  const [fates, setFates] = useState<ReadonlyMap<string, Fate>>(new Map());
  const [walk, setWalk] = useState<{ of: NextDay; said: string } | null>(null);
  // Where tomorrow is full or a day off, what harms nobody by waiting goes to the next day with room for it.
  const [rooms, setRooms] = useState<ReadonlyMap<string, string> | null>(null);
  useEffect(() => void window.nv.noticed.ask<LeftToday>('enough').then((l) => setRooms(new Map((l?.waits ?? []).filter((w) => w.to > addDays(today, 1)).map((w) => [`${w.path}\n${w.line}`, w.to]))), () => setRooms(new Map())), [today]);
  const roomOf = (t: Mine) => rooms?.get(`${t.path}\n${t.line}`);
  const fatesOf = (t: Mine) => { const iso = roomOf(t); return iso ? [...FATES.slice(0, 2), { id: 'room' as const, label: upper(soonIn(iso, today)), title: 'The next day with room for it' }, ...FATES.slice(2)] : FATES; };
  const fateOf = (t: Mine): Fate => fates.get(t.key) ?? (roomOf(t) ? 'room' : 'tomorrow');
  const finish = async () => {
    setHeld({ left, did });
    for (const t of left) {
      const fate = fateOf(t);
      if (fate === 'done') await window.nv.tasks.tick(t.path, t.line, t.text, true);
      else if (fate === 'tomorrow') await window.nv.tasks.plan(t.path, t.line, t.text, 'scheduled', addDays(today, 1));
      else if (fate === 'room') await window.nv.tasks.plan(t.path, t.line, t.text, 'scheduled', roomOf(t)!);
      else if (fate === 'someday') await window.nv.tasks.plan(t.path, t.line, t.text, 'someday', true);
    }
    reload();
    const moved = left.filter((t) => fateOf(t) === 'tomorrow').length;
    const later = left.filter((t) => fateOf(t) === 'room').length;
    const said = `That is the day done.${moved ? ` ${some(moved, 'task waits', 'tasks wait', true)} for tomorrow.` : ''}${later ? ` ${some(later, 'task has', 'tasks have', true)} a day with room for ${later === 1 ? 'it' : 'them'}.` : ''}`;
    // The last of it is tomorrow, walked through while there is still tonight to put it right.
    const next = await window.nv.noticed.ask<NextDay>('tomorrow').catch(() => null);
    if (next?.hitches) return setWalk({ of: next, said });
    const first = next?.steps.find((s) => s.at !== null);
    closeTaskDialog();
    toast(`${said}${first ? ` ${upper(next!.words)} begins with ${quote(first.name)} at ${clockAt(first.at!)}${rooms?.size ? '' : ', and nothing stands in its way'}.` : ''}`);
  };
  const done = did ? `${some(did, 'task', 'tasks', true)} done today.` : '';
  if (walk) return (
    <Ask onClose={closeTaskDialog} wide title={`${upper(walk.of.words)}, before you stop`} say={<>{walk.said} {walkSays(walk.of)}</>} no="That will do">
      <div className="dy-list"><TomorrowWalk of={walk.of} onLeave={closeTaskDialog} /></div>
    </Ask>
  );
  return (
    <Ask onClose={closeTaskDialog}
      wide={left.length > 0}
      title="Finish the day"
      say={!mine || !rooms ? 'Reading your tasks' : left.length ? `${done} ${some(left.length, 'is', 'are', true)} still open. Say where ${left.length === 1 ? 'it goes' : 'each goes'}.`.trim() : `${done} Nothing for today is left open.`.trim()}
      ok="Finish the day"
      onGo={mine && rooms ? () => finish().catch((e) => { setHeld(null); throw e; }) : undefined}
    >
      {rooms && left.length > 0 && (
        <Rows name="Still open" className="sl-list d-scroll sl-fates">
          {left.map((t) => <Row key={t.key} name={wordsOf(t, today)} aside={<PickOne<Fate> name={`Where “${wordsOf(t, today)}” goes`} of={fatesOf(t)} value={fateOf(t)} onChange={(fate) => setFates((m) => new Map(m).set(t.key, fate))} />} />)}
        </Rows>
      )}
    </Ask>
  );
}

export function TaskDialogs() {
  const out = useTaskDialog();
  if (!out) return null;
  return out.kind === 'find' ? <FindTasks key={`${out.path}${out.text.length}`} of={out} /> : out.kind === 'plan' ? <PlanDay /> : <FinishDay />;
}
