// A meeting's note: what it says, read once for every part of the page that draws it, and the one way to change it.

import { useEffect, useMemo, useState } from 'react';
import type { MeetingContext } from '../../../../../main/reviews';
import { isoDay } from '../../../../../shared/days';
import { displayTitle } from '../../../../../shared/markdown';
import { readTranscript, type TranscriptPartRead } from '../../../../../shared/meeting-notes';
import { readSpeakerNames, shownLines, speakerPartKey, speakerSuggestions, type SpeakerNames } from '../../../../../shared/meeting-speakers';
import { lengthMs } from '../../../../../shared/meeting-words';
import { isMeetingNote, notePeople } from '../../../../../shared/meetings';
import { isPrivatePath } from '../../../../../shared/private';
import { lengthWords, type TranscriptLine } from '../../../../../shared/recorder';
import { readMeeting, splitTranscript, type MeetingRec } from '../../../../../shared/work-meetings';
import { resolveFile } from '../../../lib/resolve';
import { docs } from '../../../state/docs';
import { moduleChanged } from '../../../state/modules';
import { usePerson } from '../../../state/person';
import { showError, toast, useApp } from '../../../state/store';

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
  today: string;
}

export function useMeetingNote(path: string, text: string | null, canEdit: boolean): MeetingNote | null {
  const props = useApp((s) => s.byPath.get(path)?.props);
  const files = useApp((s) => s.files);
  const revision = useApp((s) => s.revision);
  const me = usePerson() ?? undefined;
  const meeting = text !== null && !isPrivatePath(path) && isMeetingNote(path, props ?? {});
  const [about, setAbout] = useState<MeetingContext | null>(null);
  useEffect(() => {
    if (!meeting) return setAbout(null);
    let live = true;
    window.nv.meetings.context(path).then((c) => live && setAbout(c), () => undefined);
    return () => void (live = false);
  }, [path, revision, meeting]);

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
      written: !!rec.summary || rec.decisions.length > 0 || rec.actions.length > 0 || /(^|\n)##\s+(open|discussion)\b/i.test(text),
      today: isoDay(new Date()),
    };
  }, [meeting, path, props, text, canEdit, about, parts]);
}

/** Writes a note, open or not, and says so with the way back while nothing else has changed it. */
export async function put(path: string, next: string, words?: string, back?: () => void): Promise<void> {
  const before = await docs.readThrough(path);
  if (before === next) return void (words && toast(words));
  await docs.writeThrough(path, next, 'meeting');
  moduleChanged();
  if (!words) return;
  const undo = async () => {
    if ((await docs.readThrough(path)) !== next) return toast('The note changed since, so nothing was undone.');
    await docs.writeThrough(path, before, 'meeting');
    moduleChanged();
    back?.();
  };
  toast(words, { label: 'Undo', run: () => void undo().catch(showError) });
}
