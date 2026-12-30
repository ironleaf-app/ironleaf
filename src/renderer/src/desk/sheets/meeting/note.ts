// A meeting's note: what it says, read once for every part of the page that draws it, and the one way to change it.

import { useEffect, useMemo, useState } from 'react';
import type { MeetingContext } from '../../../../../main/reviews';
import { isoDay } from '../../../../../shared/days';
import { displayTitle } from '../../../../../shared/markdown';
import { readTranscript, type TranscriptPartRead } from '../../../../../shared/meeting-notes';
import { speakerTalkShares } from '../../../../../shared/meeting-result';
import { readSpeakerNames, shownLines, speakerPartKey, speakerSuggestions, type SpeakerNames } from '../../../../../shared/meeting-speakers';
import { whoSpoke } from '../../../../../shared/meeting-sums';
import { lengthMs } from '../../../../../shared/meeting-words';
import { isMeetingNote, notePeople } from '../../../../../shared/meetings';
import { isPrivatePath } from '../../../../../shared/private';
import { lengthWords, type TranscriptLine } from '../../../../../shared/recorder';
import { readMeeting, splitTranscript, type MeetingRec } from '../../../../../shared/work-meetings';
import { resolveFile } from '../../../lib/resolve';
import { docs } from '../../../state/docs';
import { moduleChanged } from '../../../state/modules';
import { useNotebookAt } from '../../../state/notebooks';
import { usePerson } from '../../../state/person';
import { showError, toast, useApp } from '../../../state/store';
import { hearOnly } from './only';

/** One recording: where its sound is (null when it wasn't kept), what was said, and who the voices are. */
export interface SoundPart extends TranscriptPartRead {
  rel: string | null;
  key: string;
  names: SpeakerNames;
  /** The lines as they read, voices by their names. */
  shown: TranscriptLine[];
}

export interface MeetingNote {
  path: string;
  text: string;
  canEdit: boolean;
  rec: MeetingRec;
  about: MeetingContext | null;
  parts: SoundPart[];
  /** Everyone a voice could be, the likeliest first. */
  known: string[];
  /** How long it ran, in words, when it was recorded. */
  length: string;
  /** Something came of it: a summary, decisions or tasks. */
  written: boolean;
  /** No recording and no headings, but words typed at it all the same: what it changes can be worked out from those. */
  typed: boolean;
  today: string;
}

/** How many words somebody typed in a note: not its fields, headings, or a list's empty lines. */
export const typedWords = (text: string): number => text.replace(/^---\n[\s\S]*?\n---(?:\n|$)/, '').split('\n').filter((l) => !/^\s*(?:#|>|!\[)/.test(l)).join(' ').split(/[^\p{L}\p{N}’']+/u).filter(Boolean).length;

/** A page of a notebook is plain until it says it is a meeting's: by its type or a tag, by its day or who was there, or by
 *  a recording in it. Its name alone, or its section's, only puts it on the Meetings page. */
const saysMeeting = (text: string, props: Record<string, unknown>): boolean =>
  isMeetingNote('', props) || ['date', 'when', 'day', 'held', 'people', 'attendees', 'with'].some((k) => props[k] !== undefined && props[k] !== null && props[k] !== '') || !!splitTranscript(text).section;

export function useMeetingNote(path: string, text: string | null, canEdit: boolean): MeetingNote | null {
  const props = useApp((s) => s.byPath.get(path)?.props);
  const files = useApp((s) => s.files);
  const revision = useApp((s) => s.revision);
  const me = usePerson() ?? undefined;
  const inBook = !!useNotebookAt(path);
  const meeting = text !== null && !isPrivatePath(path) && isMeetingNote(path, props ?? {}) && (!inBook || saysMeeting(text, props ?? {}));
  const [about, setAbout] = useState<MeetingContext | null>(null);
  useEffect(() => {
    if (!meeting) return setAbout(null);
    let live = true;
    window.nv.meetings.context(path).then((c) => live && setAbout(c), () => undefined);
    return () => void (live = false);
  }, [path, revision, meeting]);

  // One person's words are picked for as long as the note is up.
  useEffect(() => () => hearOnly(null), [path]);

  const section = useMemo(() => (meeting ? splitTranscript(text).section : ''), [meeting, text]);
  const read = useMemo(() => (section ? readTranscript(section) : []), [section]);
  const front = meeting ? text.slice(0, text.indexOf('\n---', 3) + 1) : '';
  const parts = useMemo(
    () =>
      read.map((p, i): SoundPart => {
        const key = speakerPartKey(i, p.heading);
        const names = readSpeakerNames(`${front}---\n`, key);
        return { ...p, key, names, rel: p.recording ? resolveFile(p.recording, path) : null, shown: shownLines(p.lines, names, me) };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [read, front, path, files, me],
  );
  return useMemo(() => {
    if (!meeting) return null;
    const rec = readMeeting({ path, title: displayTitle(path, props), props: props ?? {}, content: text });
    const written = !!rec.summary || rec.decisions.length > 0 || rec.actions.length > 0 || /(^|\n)##\s+(open|discussion)\b/i.test(text);
    const ran = parts.reduce((sum, p) => sum + (lengthMs(p.length) ?? 0), 0);
    return {
      path,
      text,
      canEdit,
      rec,
      about,
      parts,
      known: speakerSuggestions(notePeople(text, props ?? {}), about?.people ?? []),
      length: ran ? lengthWords(ran) : '',
      written,
      typed: !written && !parts.length && typedWords(text) >= 6,
      today: isoDay(new Date()),
    };
  }, [meeting, path, props, text, canEdit, about, parts]);
}

/** Who did the talking, the most first; nobody when the voices weren't told apart. */
export const talkers = (parts: readonly SoundPart[], me: string | undefined) => whoSpoke(parts.flatMap((p) => (p.shown.some((l) => l.who) ? speakerTalkShares(p.lines, p.names, me) : [])));

/** Says what was done in a note, with the way back while nothing else has changed it. */
function sayDone(path: string, before: string, now: string, words: string, back?: () => void): void {
  const undo = async () => {
    if ((await docs.readThrough(path)) !== now) return toast('The note changed since, so nothing was undone.');
    await docs.writeThrough(path, before, 'meeting', { quietSync: true });
    moduleChanged();
    back?.();
    toast('Undone.');
  };
  toast(words, { label: 'Undo', run: () => void undo().catch(showError) });
}

/** Writes a note, open or not, and says so with the way back. */
export async function put(path: string, next: string, words?: string, back?: () => void): Promise<void> {
  const before = await docs.readThrough(path);
  if (before === next) return void (words && toast(words));
  await docs.writeThrough(path, next, 'meeting');
  moduleChanged();
  if (words) sayDone(path, before, next, words, back);
}

/** A change asked for in a note, said the same way. Says whether it was made. */
export async function changeIn(path: string, change: () => Promise<unknown>, words: string): Promise<boolean> {
  try {
    const before = await docs.readThrough(path);
    await change();
    moduleChanged();
    sayDone(path, before, await window.nv.notes.read(path), words);
    return true;
  } catch (err) {
    showError(err);
    return false;
  }
}
