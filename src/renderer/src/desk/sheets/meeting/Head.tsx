// The top of a meeting's note: who, when and how long in a sentence, the one thing to do next, and what the assistant
// has written in pencil until it is kept.

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { findMomentForText } from '../../../../../shared/meeting-result';
import { allSpeakerNames } from '../../../../../shared/meeting-speakers';
import { CHECK_LIMIT, findUncertain } from '../../../../../shared/meeting-words';
import { parseMeetingJoinUrl } from '../../../../../shared/meeting-join';
import { isBusy, jobsForNote, type TranscriptLine } from '../../../../../shared/recorder';
import { meetingTimeWords } from '../../../../../shared/work-meetings';
import type { RecorderStatus } from '../../../../../main/meeting-recorder';
import { aiReadyOrSay } from '../../../components/AiSetup';
import type { MenuItem } from '../../../components/Menu';
import { openMenu } from '../../../components/Menu';
import { joinAndRecordMeetingNote } from '../../../lib/joinAndRecord';
import * as A from '../../../state/actions';
import { calendarName, connectedOf, putOnCalendar, useConnections } from '../../../state/connections';
import { dropJob, keepJob, putAway, stopWorkingOut, undoJob, useMeetingJob, workOut } from '../../../state/meetingJob';
import { usePartOn, useModuleOn } from '../../../state/modules';
import { openPersonByName } from '../../../state/openRef';
import { discardJob, dismissAutoTitle, dismissJob, finishJob, jobFor, panelShown, retryJob, startRecording, switchMic, undoAutoTitle, useAutoTitleUndo, useMics, useRecorder, type JobView } from '../../../state/recorder';
import { saveSharePdf } from '../../../state/share';
import { savePrefs, showError, toast, usePrefs } from '../../../state/store';
import { fixesFor, loadWordFixes, minutesCheckSkipped, skipMinutesCheck, transcriptFingerprint, unskipMinutesCheck } from '../../../state/wordFixes';
import { workCall, workDid } from '../../../state/workModules';
import { Btn, Meter } from '../../kit/parts';
import { After } from './After';
import { Band } from './Band';
import { useInk, useReadingInk, type Ink } from './ink';
import { Live, micItems } from './Live';
import type { MeetingNote } from './note';
import { filledLines, keepPencil, rubOut, stillPencil, usePencil } from './pencil';
import { Prep } from './Prep';
import { bare, dayWords, listWords } from './say';
import { BringIn, CheckWords, FollowUp, type Doubt } from './Slips';
import { play, toggle, useSound } from './sound';
import { findTasks, hearAgain, nextMeeting, stop, thinStretches, useDoing, writeUp } from './writing';

let asked: { at: number; status: Promise<RecorderStatus | null> } | null = null;
function useRecorderStatus(): RecorderStatus | null {
  const [status, setStatus] = useState<RecorderStatus | null>(null);
  useEffect(() => {
    if (!asked || Date.now() - asked.at > 60_000) asked = { at: Date.now(), status: window.nv.recorder.status().catch(() => null) };
    void asked.status.then(setStatus);
  }, []);
  return status;
}

/** Where in a recording each thing was said, looked for once. */
const moments = new WeakMap<readonly TranscriptLine[], Map<string, number | null>>();
function saidAt(raw: string, lines: readonly TranscriptLine[]): number | null {
  const known = moments.get(lines) ?? new Map<string, number | null>();
  moments.set(lines, known);
  if (!known.has(raw)) known.set(raw, findMomentForText(raw.replace(/^[-*+] (\[.\] )?/, ''), lines));
  return known.get(raw)!;
}

/** Who, when, how long, where and for what. */
function Sentence({ m, onFacts }: { m: MeetingNote; onFacts?(): void }) {
  const { rec, about, length, today } = m;
  const time = meetingTimeWords(rec.time);
  const project = about?.projects.find((p) => p.why === 'property');
  const shown = rec.people.slice(0, 8);
  const more = rec.people.length - shown.length;
  const where = rec.where && !parseMeetingJoinUrl({ where: rec.where }) ? `, ${/^(teams|zoom|meet|google|phone|a call)\b/i.test(rec.where) ? 'on ' : 'at '}${rec.where.replace(/^The\b/, 'the')}` : '';
  const forWhat = project ?? rec.project;
  // The full stop stays on the line of the last name it follows.
  const last = (what: ReactNode, end: boolean) => (end ? <span className="pp-stop">{what}.</span> : what);
  return (
    <p className="pp-about">
      {rec.dated ? dayWords(rec.date, today) : 'No day set'}
      {time && ` at ${time}`}
      {length && !(rec.actions.length || rec.decisions.length || rec.questions.length) && `, for ${length}`}
      {shown.map((who, i) => (
        <Fragment key={who}>
          {i === 0 ? ', with ' : i === shown.length - 1 && !more ? ' and ' : ', '}
          {last(<button type="button" className="d-link" onClick={(e) => void openPersonByName(who, A.whereOf(e))}>{who}</button>, i === rec.people.length - 1 && !where && !forWhat)}
        </Fragment>
      ))}
      {more > 0 && <span title={listWords(rec.people.slice(8))}> and {more} others</span>}
      {where}
      {forWhat ? <>, for {last(project ? <button type="button" className="d-link" onClick={(e) => A.openPath(project.path, { where: A.whereOf(e) })}>{project.name}</button> : rec.project, true)}</> : (more > 0 || where || !shown.length) && '.'}
      {onFacts && <> <button type="button" className="pp-change" onClick={onFacts}>Change</button></>}
    </p>
  );
}

/** A recording being finished, or one that needs the person: said in a sentence with what can be done about it. */
function Job({ job, canEdit }: { job: JobView; canEdit: boolean }) {
  const go = (what: Promise<void>) => void what.catch(showError);
  if (job.working || job.phase === 'stopped')
    return (
      <div className="pp-job" role="status">
        <p>{job.phase === 'transcribing' ? 'Writing down the last of what was said.' : job.phase === 'settling' ? 'Telling the voices apart.' : job.phase === 'notes' ? 'Writing up the summary, decisions and tasks.' : 'Saving the recording into this note.'} You can carry on with something else.</p>
        {job.phase === 'transcribing' && job.progress && <Meter {...job.progress} of={job.progress.total} />}
      </div>
    );
  if (job.interrupted)
    return (
      <div className="pp-job" role="status">
        <p>{job.phase === 'recording' ? 'Ironleaf closed while this was being recorded.' : 'Ironleaf closed while this was being written up.'} What was recorded is safe.</p>
        {canEdit && <Btn kind="main" onClick={() => go(finishJob(job.id))}>Finish it</Btn>}
        <Btn kind="quiet" title="The recording goes to Recently deleted" onClick={() => go(discardJob(job.id))}>Throw it away</Btn>
      </div>
    );
  return (
    <div className="pp-job" data-tone={job.phase === 'error' ? 'late' : undefined} role="status">
      <p>{job.words}</p>
      {job.canSetup && <Btn onClick={() => A.openSettings('models')}>Set it up</Btn>}
      {job.canRetry && canEdit && <Btn onClick={() => go(retryJob(job.id))}>Try again</Btn>}
      <Btn kind="quiet" onClick={() => dismissJob(job.id)}>Leave it</Btn>
    </div>
  );
}

export function MeetingHead({ m, tabId, live, onFacts }: { m: MeetingNote; tabId: string; live: boolean; onFacts?(): void }) {
  const { path, parts, rec, canEdit, written, typed, today } = m;
  const recorder = useRecorder();
  const here = recorder.live.note === path && isBusy(recorder.live);
  const elsewhere = !here && isBusy(recorder.live);
  const status = useRecorderStatus();
  const pencil = usePencil(path);
  const doing = useDoing(path);
  const came = useMeetingJob(path);
  const autoTitle = useAutoTitleUndo(path);
  const sound = useSound(parts.map((p) => p.rel));
  const calendars = connectedOf(useConnections());
  const mics = useMics();
  const prefs = usePrefs();
  const [weekly, series] = [useModuleOn('weekly'), usePartOn('meetings', 'series')];
  const [slip, setSlip] = useState<'email' | 'words' | 'bring' | null>(null);
  const [checked, setChecked] = useState(0);
  const rel = parts.find((p) => p.rel)?.rel ?? null;
  const lines = useMemo(() => parts.flatMap((p) => p.lines), [parts]);

  useEffect(() => {
    panelShown(path, true);
    void loadWordFixes().then(() => setChecked((n) => n + 1), () => undefined);
    return () => panelShown(path, false);
  }, [path]);

  const print = useMemo(() => transcriptFingerprint(parts), [parts]);
  const project = m.about?.projects[0]?.path ?? null;
  const doubts = useMemo((): Doubt[] => {
    if (!written || !lines.length || minutesCheckSkipped(path, print)) return [];
    const known = [...(m.about?.known ?? m.about?.people ?? []), ...parts.flatMap((p) => Object.values(p.names)), ...Object.values(fixesFor(project))];
    return parts.flatMap((p, part) => findUncertain(p.lines, known).map((u) => ({ ...u, part }))).slice(0, CHECK_LIMIT);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [written, lines, parts, m.about, path, print, project, checked]);
  // Asked for from elsewhere (a PDF or an email going out with doubtful words in it).
  useEffect(() => {
    const show = (e: Event) => {
      if ((e as CustomEvent).detail !== path) return;
      unskipMinutesCheck(path);
      setChecked((n) => n + 1);
      setSlip('words');
    };
    window.addEventListener('nv-minutes-check', show);
    return () => window.removeEventListener('nv-minutes-check', show);
  }, [path]);

  const filled = useMemo(() => filledLines(m.text), [m.text]);
  const pencilled = useMemo(() => stillPencil(filled, pencil).length, [filled, pencil]);
  const said = useMemo(
    () => new Map(rel ? filled.flatMap(({ raw }) => {
      const at = /^[-*+] /.test(raw) && !/\[\[[^\]]*#\d+:\d\d/.test(raw) ? saidAt(raw, lines) : null;
      return at === null ? [] : [[raw, at] as const];
    }) : []),
    [rel, filled, lines],
  );
  const hear = useCallback((at: number) => rel && play(rel, at), [rel]);
  useInk(tabId, useMemo((): Ink | null => (live ? { pencil, names: allSpeakerNames(m.text), moments: said, play: hear } : null), [live, pencil, m.text, said, hear]));
  const top = useRef<HTMLElement>(null);
  const pencilBack = useRef<(() => void) | null>(null);
  useReadingInk(top, m.text, pencil, !live);

  const job = jobFor(recorder, path);
  const join = parseMeetingJoinUrl({ where: rec.where });
  if (here) return <Live path={path} job={job} known={m.known} call={!!join} />;

  const unfinished = jobsForNote(recorder.jobs, path).filter((j) => j.interrupted || j.working);
  const told = unfinished.length ? unfinished : job && !(job.phase === 'done' && pencilled) ? [job] : [];
  const past = rec.dated && rec.date < today;
  // A task noted before a meeting starts doesn't make it one that has been.
  const ahead = rec.dated && !past && !rec.summary && !parts.length;
  const record = () => void startRecording(path).catch(showError);
  const waits = !!came.job && !came.job.kept;
  const kept = () => {
    dismissAutoTitle(path);
    if (job?.phase === 'done') dismissJob(job.id);
  };
  const keepAll = async (letter: { subject: string; text: string }) => {
    if (!(await keepJob(path, letter))) return;
    pencilBack.current = keepPencil(path);
    kept();
    // The page is shorter now: back to its top, where what was done is said.
    requestAnimationFrame(() => top.current?.closest('.n-head')?.scrollIntoView({ block: 'start' }));
  };
  const takeBack = async () => {
    const words = await undoJob(path);
    if (!words) return;
    pencilBack.current?.();
    pencilBack.current = null;
    toast(words);
  };
  const rubAll = async () => {
    await dropJob(path);
    const back = () => void undoJob(path);
    if (pencilled) await rubOut(path, back);
    else toast('Rubbed out.', { label: 'Undo', run: back });
  };
  const gaps = written ? thinStretches(m) : [];
  const canWork = (written || typed) && canEdit && !waits && !came.making;
  const work = () => void (aiReadyOrSay() && workOut(path));
  const recap = async (at: HTMLElement) => {
    const rooms = await window.nv.teamChannels.list();
    const post = (channelId: string) => void window.nv.teamChannels.postRecap({ channelId, meetingPath: path }).then(() => toast('Posted what was agreed to the team.', { label: 'Open', run: () => A.openTeam(`channels:${channelId}`) }), showError);
    if (rooms.length > 1) openMenu(at, rooms.map((r) => ({ label: r.name, run: () => post(r.id) })));
    else post(rooms[0]?.id ?? 'general');
  };
  const more = (at: HTMLElement): MenuItem[] => [
    ...(lines.length && canEdit ? [{ label: written ? 'Write it up again' : 'Write it up', icon: 'sparkle' as const, run: () => void writeUp(m) }, { label: 'Find tasks it missed', icon: 'sparkle' as const, run: () => void findTasks(m) }] : []),
    ...(canWork ? [{ label: 'Work out what it changes', icon: 'sparkle' as const, run: work }] : []),
    ...(gaps.length && canEdit ? [{ label: 'Hear the short stretches again', icon: 'refresh' as const, run: () => void hearAgain(m, gaps) }] : []),
    ...(doubts.length && canEdit ? [{ label: `Check ${doubts.length === 1 ? 'a word' : `${doubts.length} words`}`, icon: 'pencil' as const, run: () => setSlip('words') }] : []),
    { separator: true },
    ...(canEdit ? [{ label: parts.length ? 'Record another part' : 'Record', icon: parts.length ? 'plus' as const : 'mic' as const, disabled: elsewhere, run: record }, { label: 'Bring in a transcript…', icon: 'file' as const, run: () => setSlip('bring') }] : []),
    { label: 'Microphone', icon: 'mic', submenu: micItems(mics, (id) => void switchMic(id).catch(showError)) },
    ...(status?.systemAudio ? [{ label: 'Record this PC’s sound too', checked: prefs.meetingSystemAudio, run: () => void savePrefs({ meetingSystemAudio: !prefs.meetingSystemAudio }).catch(showError) }] : []),
    { separator: true },
    ...(written ? [{ label: 'Post what was agreed to the team', icon: 'send' as const, run: () => void recap(at).catch(showError) }] : []),
    ...(written && weekly ? [{ label: 'Add it to this week’s update', icon: 'calendar' as const, run: () => void workDid(workCall<{ path: string; added: boolean }>('weekly', 'meeting-review', path, `${rec.summary}\n\n${rec.decisions.map((d) => `- ${d.text}`).join('\n')}`), (r) => (r.added ? 'Added to this week’s update.' : 'It is already in this week’s update.')) }] : []),
    ...(canEdit && rec.dated ? calendars.map((c) => ({ label: rec.calendarEvent && rec.calendarId.startsWith(c.provider === 'microsoft' ? 'outlook:' : 'google:') ? `Update it on ${calendarName(c)}` : `Put it on ${calendarName(c)}`, icon: 'calendar' as const, run: () => void putOnCalendar({ provider: c.provider, kind: 'meeting', path }) })) : []),
    ...(canEdit && !rec.series && series ? [{ label: 'Make it a regular meeting', icon: 'refresh' as const, run: () => void workDid(workCall('meetings', 'make-series', path, {}), 'It is a regular meeting now.') }] : []),
  ];

  return (
    <section className="pp-head" ref={top} aria-label="This meeting">
      <Sentence m={m} onFacts={canEdit ? onFacts : undefined} />
      {told.map((j) => <Job key={j.id} job={j} canEdit={canEdit} />)}
      {doing && (
        <div className="pp-job" data-tone={doing.error ? 'late' : undefined} role="status">
          <p>{doing.error ?? `${doing.words} You can carry on with something else.`}</p>
          <Btn kind="quiet" onClick={() => stop(path)}>{doing.error ? 'Leave it' : 'Stop'}</Btn>
        </div>
      )}
      {came.making && (
        <div className="pp-job" role="status">
          <p>Working out what it changes in its project, and drafting the follow-up email.</p>
          <Btn kind="quiet" onClick={() => stopWorkingOut(path)}>Stop</Btn>
        </div>
      )}
      {came.error && (
        <div className="pp-job" data-tone="late" role="status">
          <p>{came.error}</p>
          <Btn onClick={() => void workOut(path)}>Try again</Btn>
          <Btn kind="quiet" onClick={() => putAway(path)}>Leave it</Btn>
        </div>
      )}
      {came.fresh && came.job?.kept && (
        <div className="pp-job pa-kept" role="status">
          <p>{came.job.kept.words} The email is ready to send.</p>
          <Btn kind="main" onClick={() => setSlip('email')}>Open the email</Btn>
          {came.job.canUndo && <Btn onClick={() => void takeBack()}>Undo</Btn>}
          <Btn kind="quiet" onClick={() => putAway(path)}>Done</Btn>
        </div>
      )}
      {!unfinished.length && (
        <div className="pp-do">
          {rel && (written || !lines.length) ? <Btn kind={pencilled || waits || came.fresh ? undefined : 'main'} onClick={() => toggle(sound?.rel ?? rel)}>{sound?.playing ? 'Pause' : 'Play'}</Btn>
            : lines.length && !written ? !told.some((j) => j.canRetry) && <Btn kind="main" disabled={!canEdit || !!doing} onClick={() => void writeUp(m)}>Write it up</Btn>
            : (!written || ahead) && canEdit && !elsewhere ? (
              join && !past ? <><Btn kind="main" onClick={() => void joinAndRecordMeetingNote({ path, where: rec.where }).catch(showError)}>Join and record</Btn><Btn onClick={record}>Record</Btn></> : <Btn kind={past ? undefined : 'main'} onClick={record}>Record</Btn>
            ) : null}
          {typed && canWork && (!rec.dated || rec.date <= today) && <Btn kind={past ? 'main' : undefined} onClick={work}>Work out what it changes</Btn>}
          {(written || lines.length > 0) && (
            <>
              <Btn kind="quiet" onClick={() => setSlip('email')}>Follow-up email</Btn>
              <Btn kind="quiet" onClick={() => void saveSharePdf(path)}>Minutes as a PDF</Btn>
              {canEdit && <Btn kind="quiet" onClick={() => void nextMeeting(m)}>Next meeting</Btn>}
            </>
          )}
          <Btn kind="quiet" aria-haspopup="menu" aria-label="More for this meeting" onClick={(e) => openMenu(e.currentTarget, more(e.currentTarget))}>More</Btn>
        </div>
      )}
      {elsewhere && !written && <p className="pp-aside">Another meeting is being recorded: <button type="button" className="d-link" onClick={() => A.openPath(recorder.live.note!, { where: 'current' })}>{bare(A.displayName(recorder.live.note!))}</button>.</p>}
      {!written && !parts.length && !past && !elsewhere && status?.transcriber && !status.transcriber.ready && <p className="pp-aside">The sound will be kept, but nothing is set up to write it down. <button type="button" className="d-link" onClick={() => A.openSettings('models')}>Set it up</button></p>}
      <Band m={m} />
      {waits && !came.making && <After m={m} now={came} title={!!autoTitle} onKeep={(letter) => void keepAll(letter)} onRub={() => void rubAll().catch(showError)} onOldName={() => void undoAutoTitle(path)} />}
      {(pencilled > 0 || autoTitle) && (!waits || came.making) && (
        <div className="n-bar pp-bar" data-pencil role="region" aria-label="What the assistant wrote">
          <p>{pencilled ? `${job?.phase === 'done' && job.words ? job.words : 'What the assistant wrote is in pencil.'} Change any line to make it yours.` : 'The assistant named this from what was said.'}</p>
          {autoTitle && <Btn kind="quiet" onClick={() => void undoAutoTitle(path)}>Put the old name back</Btn>}
          {pencilled > 0 && canEdit && <Btn kind="quiet" onClick={() => void rubOut(path).catch(showError)}>Rub it out</Btn>}
          <Btn kind="main" onClick={() => (keepPencil(path), kept())}>Keep it</Btn>
        </div>
      )}
      {!past && !written && !parts.length && <Prep path={path} today={today} />}
      {slip === 'email' && <FollowUp m={m} onClose={() => setSlip(null)} />}
      {slip === 'words' && <CheckWords m={m} doubts={doubts} onSkip={() => (skipMinutesCheck(path, print), setChecked((n) => n + 1))} onClose={() => setSlip(null)} />}
      {slip === 'bring' && <BringIn path={path} onClose={() => setSlip(null)} />}
    </section>
  );
}
