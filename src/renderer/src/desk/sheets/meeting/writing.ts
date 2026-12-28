// What the assistant and the recording can do for a meeting's note: write it up, find tasks it missed, hear a stretch
// again, tell the voices apart. One at a time for a note, and each goes on when its page is left.

import { useSyncExternalStore } from 'react';
import { isoOf } from '../../../../../shared/hub';
import { applyMeetingMinutes, hasMinutesExisting, minutesFallbackWords, minutesWords, readMinutesExisting, tidiedWords } from '../../../../../shared/meeting-minutes';
import { fillVoiceOwners, readTranscript, relabelTranscriptSpeakers } from '../../../../../shared/meeting-notes';
import { carrySpeakerNames, marksFromLines, readSpeakerNames, speakerPartKey, speakersFallbackWords, speakersSettledWords, tryWriteSpeakerNames, turnsFromLines, type SpeakerNames } from '../../../../../shared/meeting-speakers';
import { findThinStretches, lengthMs, replaceTranscriptStretch, type ThinStretch } from '../../../../../shared/meeting-words';
import { notePeople } from '../../../../../shared/meetings';
import { isPrivatePath } from '../../../../../shared/private';
import { downsample, encodeWav, stamp, toPcm16, transcriptText, type TranscriptLine } from '../../../../../shared/recorder';
import { ACTIONS_HEADING, addToSection } from '../../../../../shared/work-meetings';
import { aiReadyOrSay } from '../../../components/AiSetup';
import { errorMessage } from '../../../lib/errors';
import { writeLink } from '../../../lib/links';
import { resolveFile } from '../../../lib/resolve';
import { vaultSpeechNames } from '../../../lib/speechNames';
import * as A from '../../../state/actions';
import { docs } from '../../../state/docs';
import { dropJob, stopWorkingOut, workOut } from '../../../state/meetingJob';
import { getPerson } from '../../../state/person';
import { getState, toast } from '../../../state/store';
import { gapsOffered, markGapsOffered } from '../../../state/wordFixes';
import { workCall, workDid } from '../../../state/workModules';
import { put, type MeetingNote } from './note';
import { pencilFollows, pencilIn } from './pencil';
import { bare } from './say';
import { soundOf } from './sound';

export interface Doing {
  id: string;
  words: string;
  /** It can be stopped part way. */
  stops?: boolean;
  error?: string;
}
const doing = new Map<string, Doing>();
const listeners = new Set<() => void>();
function set(path: string, now: Doing | null): void {
  if (now) doing.set(path, now);
  else doing.delete(path);
  listeners.forEach((fn) => fn());
}
export function useDoing(path: string): Doing | null {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    () => doing.get(path) ?? null,
  );
}
async function run(path: string, words: string, job: (id: string) => Promise<unknown>, stops = false): Promise<void> {
  if (doing.has(path) && !doing.get(path)?.error) return;
  const id = crypto.randomUUID();
  set(path, { id, words, stops });
  let error: string | undefined;
  await job(id).catch((err) => (error = errorMessage(err)));
  if (doing.get(path)?.id === id) set(path, error ? { id, words, error } : null);
}
export function stop(path: string): void {
  const now = doing.get(path);
  if (now?.stops) void window.nv.recorder.cancel(now.id);
  set(path, null);
}

/** The summary, decisions, tasks and questions made from what was said, put into the note in pencil. */
export async function writeUp({ path, rec, about: known }: MeetingNote): Promise<void> {
  if (!aiReadyOrSay()) return;
  await run(path, 'Writing it up from what was said.', async (id) => {
    // Pressed before the page had looked up who and what it is about: looked up now, never a press that does nothing.
    const about = known ?? (await window.nv.meetings.context(path));
    const before = await docs.readThrough(path);
    const parts = readTranscript(before);
    const held = readMinutesExisting(before);
    const existing = hasMinutesExisting(held);
    const attendees = notePeople(before, getState().byPath.get(path)?.props ?? {});
    const me = about?.me ?? getPerson() ?? undefined;
    const who = { people: about?.people ?? rec.people, date: about?.date ?? rec.date, ...(attendees.length ? { attendees } : {}), ...(me ? { me } : {}) };
    const voices = parts.map((p, i) => ({ heading: p.heading, marks: marksFromLines(p.lines, 'mix'), names: readSpeakerNames(before, speakerPartKey(i, p.heading)) })).filter((p) => p.marks.length);
    const transcript = parts.length > 1 ? parts.map((p, i) => `— Part ${i + 1} —\n${transcriptText(p.lines)}`).join('\n\n') : transcriptText(parts[0]?.lines ?? []);
    const r = await window.nv.recorder.minutes(path, { title: A.titleOf(path), transcript, ...who, ...(voices.length ? { speakers: { parts: voices } } : {}), ...(existing ? { existing: held } : {}) }, id);
    if (doing.get(path)?.id !== id) return;
    if (!r.minutes) throw new Error(r.error ?? 'The notes couldn’t be made.');
    const now = await docs.readThrough(path);
    const rel = parts[0]?.recording ? resolveFile(parts[0].recording, path) : null;
    const names = getState().notes.filter((n) => n.path !== path && !isPrivatePath(n.path)).map((n) => (n.label || n.title).trim()).filter(Boolean);
    const made = applyMeetingMinutes(now, r.minutes, { ...who, docs: names, ...(existing ? { merged: true } : {}), ...(rel ? { timeLink: (t: number) => writeLink(rel, path, { heading: stamp(t), alias: stamp(t) }) } : {}) });
    const words = [r.partial ? minutesFallbackWords() : minutesWords(r.minutes, made.added), !r.partial && made.tidied ? tidiedWords(made.tidied) : '', r.left?.words].filter(Boolean).join(' ');
    // On its own page the pencil says it all, with one way to take it back. It is said where something was changed that
    // was there before, or didn't come back whole, and wherever else the person has gone.
    const say = existing || r.partial || !!r.left || A.activePath() !== path;
    await put(path, made.text, say ? words : undefined, () => (stopWorkingOut(path), void dropJob(path)));
    pencilIn(path, now, made.text);
    // Then what it means for its project, and the email: it goes on by itself, and waits in pencil beside the notes.
    void workOut(path);
  }, true);
}

/** Tasks the plain reading missed, added under Actions in pencil. */
export async function findTasks({ path }: MeetingNote): Promise<void> {
  if (!aiReadyOrSay()) return;
  await run(path, 'Looking for tasks the notes missed.', async () => {
    const before = await docs.readThrough(path);
    const r = await window.nv.meetings.findMore(path, before);
    if (r.error) throw new Error(r.error);
    const left = r.left ? ` ${r.left.words}` : '';
    if (!r.actions.length) return toast(`The assistant found nothing more.${left}`);
    const next = r.actions.reduce((text, a) => addToSection(text, ACTIONS_HEADING, 'Actions', `- [ ] ${a.what}${a.who ? ` — ${a.who}` : ''}${a.whenWords ? `${a.who ? ' · ' : ' '}by ${a.whenWords}` : ''}`, [/^questions?$/i, /^transcript$/i]), before);
    await put(path, next, `${r.actions.length === 1 ? 'Found one more task.' : `Found ${r.actions.length} more tasks.`}${left}`);
    pencilIn(path, before, next);
  });
}

export interface Gap {
  part: number;
  rel: string;
  stretches: ThinStretch[];
}
/** Stretches of the recording that came back with too few words, and weren't offered before. */
export function thinStretches({ path, parts }: MeetingNote): Gap[] {
  const offered = new Set(gapsOffered(path));
  return parts.flatMap((p, part) => {
    const ms = lengthMs(p.length);
    const stretches = p.rel && ms !== null ? findThinStretches(p.lines, ms).filter((s) => !offered.has(`${part}:${s.cover}`)) : [];
    return stretches.length ? [{ part, rel: p.rel!, stretches }] : [];
  });
}

export const hearAgain = ({ path, rec }: MeetingNote, gaps: Gap[]): Promise<void> =>
  run(path, 'Hearing the short stretches again.', async () => {
    const hints = vaultSpeechNames({ note: path, title: rec.title });
    let text = await docs.readThrough(path);
    let heard = 0;
    for (const g of gaps) {
      const { data, rate } = await soundOf(g.rel);
      for (const { start, end } of g.stretches) {
        const lines: TranscriptLine[] = [];
        for (let at = start; at < end; at += 90) {
          const slice = data.subarray(Math.max(0, Math.floor(at * rate)), Math.min(data.length, Math.floor(Math.min(end, at + 90) * rate)));
          if (!slice.length) continue;
          const r = await window.nv.recorder.transcribe(encodeWav(downsample(slice, rate, 16_000), 16_000), 'audio/wav', hints, path);
          if ('error' in r) throw new Error(r.error);
          const tenth = (s: number) => Math.round(s * 10) / 10;
          if (r.segments?.length) lines.push(...r.segments.map((s) => ({ at: tenth(at + Math.max(0, s.start)), text: s.text })));
          else if (r.text.trim()) lines.push({ at: tenth(at), text: r.text.trim() });
        }
        if (!lines.length) continue;
        text = replaceTranscriptStretch(text, start, end, lines.sort((a, b) => a.at - b.at), g.part).text;
        heard++;
      }
      markGapsOffered(path, g.stretches.map((s) => `${g.part}:${s.cover}`));
    }
    await put(path, text, heard ? `Heard ${heard === 1 ? 'one stretch' : `${heard} stretches`} again.` : 'Nothing new came back from the recording.');
  });

/** Listens to a recording again for who is speaking, keeping the names already given. */
export const tellApart = ({ path, parts }: MeetingNote, index: number): Promise<void> =>
  run(path, 'Telling the voices apart.', async (id) => {
    const { rel, key } = parts[index];
    const { data, rate } = await soundOf(rel!);
    const job = `rerun-${id}`.slice(0, 40);
    await window.nv.speakers.rerunBegin(job);
    try {
      for (let at = 0; at < data.length; at += 300 * rate) {
        const slice = downsample(data.subarray(at, Math.min(data.length, at + 300 * rate)), rate, 16_000);
        if (slice.length) await window.nv.speakers.rerunAppend(job, toPcm16(slice));
      }
    } catch (err) {
      await window.nv.speakers.rerunEnd(job).catch(() => undefined);
      throw err;
    }
    const r = await window.nv.speakers.rerunEnd(job);
    if ('error' in r) throw new Error(r.error);
    if (!r.turns.length) return toast(speakersFallbackWords());
    const text = await docs.readThrough(path);
    const names = carrySpeakerNames(turnsFromLines(readTranscript(text)[index]?.lines ?? [], 'mix'), r.turns, readSpeakerNames(text, key));
    const now = relabelTranscriptSpeakers(text, index, r.turns);
    if (!now.changed) return toast('The voices came out the same as they are.');
    await nameVoices(path, key, names.names, names.lost.length ? speakersSettledWords(names.lost) : 'The voices are told apart again.', now.text);
  });

/** Who the voices of one recording are. Tasks they took on get their names too. */
export async function nameVoices(path: string, key: string, names: SpeakerNames, words: string, from?: string): Promise<void> {
  const before = await docs.readThrough(path);
  const r = tryWriteSpeakerNames(from ?? before, key, names);
  const next = fillVoiceOwners(r.text);
  await put(path, next, r.saved ? words : r.words);
  pencilFollows(path, before, next);
}

/** The next one, a week on, with what is still open as its agenda. */
export async function nextMeeting({ path, rec, about }: MeetingNote): Promise<void> {
  const day = new Date();
  day.setDate(day.getDate() + 7);
  const rel = await workDid(
    workCall<string>('meetings', 'add-meeting', {
      title: `${bare(A.titleOf(path))} follow-up`,
      date: isoOf(day),
      time: rec.time,
      where: rec.where,
      attendees: rec.people,
      project: about?.projects[0]?.path ?? '',
      agenda: rec.actions.filter((a) => !a.done).slice(0, 5).map((a) => `Review: ${a.what}`),
    }),
    'Made the next meeting, a week from today.',
  );
  if (rel) A.openPath(rel, { where: 'current' });
}
