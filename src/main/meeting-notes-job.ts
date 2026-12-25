// A meeting's notes made from its transcript, through the one door for jobs: for a recording (meeting-recorder.ts) and for
// a transcript brought in (work/meetings.ts). A long one goes in parts that fit and comes back as one, nothing cut out.

import { allLeft, type LeftOut } from '../shared/ai-jobs';
import { MEETING_NOTES_SYSTEM, meetingNotesPrompt, mergeMeetingNotes, readMeetingReply, type MeetingNotes, type SpeakersForPrompt } from '../shared/meeting-notes';
import { chunkTranscript, TRANSCRIPT_CHUNK_CHARS } from '../shared/recorder';
import type { Job, JobKind, Jobs } from './ai/jobs';

/** How long one part may take: two minutes for a short meeting, longer with the transcript, never past nine minutes. */
export const transcriptAskTimeoutMs = (transcript: string): number => Math.min(540_000, 120_000 + Math.ceil(transcript.length / 1000) * 2000);

/** A transcript in the parts it goes in: long ones, or as long as the model that answers has room for. */
export const transcriptParts = async (room: Jobs['room'] | undefined, kind: JobKind, transcript: string, rules: string): Promise<string[]> =>
  chunkTranscript(transcript, Math.min(TRANSCRIPT_CHUNK_CHARS, (await room?.(kind, rules))?.letters ?? Infinity));

export interface NotesAsk {
  /** The meeting's note: its words, and its privacy level. */
  rel: string;
  title: string;
  date: string;
  transcript: string;
  /** Names the person keeps notes on, from the notes the model may be told of. */
  people(may: (path: string) => boolean): string[];
  attendees: string[];
  me?: string;
  speakers?: SpeakersForPrompt;
  signal?: AbortSignal;
  read: Parameters<typeof readMeetingReply>[1];
}

export async function askMeetingNotes(jobs: { job: Job; room?: Jobs['room'] }, a: NotesAsk): Promise<{ notes: MeetingNotes | null; error?: string; left?: LeftOut }> {
  const chunks = await transcriptParts(jobs.room, 'transcript', a.transcript, MEETING_NOTES_SYSTEM);
  const parts: MeetingNotes[] = [];
  let left: LeftOut | undefined;
  for (let n = 0; n < chunks.length; n++) {
    if (a.signal?.aborted) return { notes: null, error: 'Stopped.' };
    const r = await jobs.job({
      kind: 'transcript',
      sources: [{ path: a.rel, title: 'The transcript', words: chunks[n], needed: true }],
      system: MEETING_NOTES_SYSTEM,
      user: (g) =>
        meetingNotesPrompt(
          { title: chunks.length > 1 ? `${a.title} (part ${n + 1} of ${chunks.length})` : a.title, date: a.date, people: a.people(g.may), ...(a.attendees.length ? { attendees: a.attendees } : {}), ...(a.me ? { me: a.me } : {}), ...(a.speakers ? { speakers: a.speakers } : {}), transcript: g.all },
          g,
        ),
      shape: (reply) => readMeetingReply(reply, a.read),
      timeoutMs: transcriptAskTimeoutMs(chunks[n]),
      maxTokens: 6000,
      ...(a.signal ? { signal: a.signal } : {}),
    });
    left = allLeft(left, r.left);
    if (!r.reply) return { notes: null, error: r.error, ...(left ? { left } : {}) };
    parts.push(r.reply);
  }
  return { notes: mergeMeetingNotes(parts), ...(left ? { left } : {}) };
}
