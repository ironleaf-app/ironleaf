// Voice notes (3.1 wave C, 9 Dec 2026): a recording made while typing in a note, with [mm:ss] marks put in as the
// person writes, so each line says where in the sound it was written. When the recording stops it is kept beside the
// note, and each mark becomes a link to that moment ("[[Voice note….weba#02:15|02:15]]"), which plays the sound from
// there (state/playback.ts). No words are heard or written down from the sound here: transcription waits for a speech
// model on this PC.

/** The property naming a note's voice recording. */
export const VOICE_PROP = 'voice recording';

/** "[02:15]", "[1:02:15]" for a moment of the recording. */
export function markWords(seconds: number): string {
  const all = Math.max(0, Math.floor(seconds));
  const h = Math.floor(all / 3600);
  const m = String(Math.floor((all % 3600) / 60)).padStart(2, '0');
  const s = String(all % 60).padStart(2, '0');
  return h ? `[${h}:${m}:${s}]` : `[${m}:${s}]`;
}

/** A plain mark not yet a link: "[02:15]" not inside "[[…]]" and not a Markdown link's text. */
const PLAIN_MARK = /(?<![[\w])\[((?:\d{1,2}:)?\d{2}:[0-5]\d)\](?![(\]])/g;

/** The note with each plain mark made a link to that moment of the recording. */
export function linkMarks(text: string, rel: string): string {
  return text.replace(PLAIN_MARK, (_m, t: string) => `[[${rel}#${t}|${t}]]`);
}

/** "02:15" or "1:02:15" as seconds. */
export function secondsOf(t: string): number | null {
  const m = /^(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)$/.exec(t.trim());
  return m ? (m[1] ? Number(m[1]) * 3600 : 0) + Number(m[2]) * 60 + Number(m[3]) : null;
}

export interface VoiceMark {
  seconds: number;
  /** The words on the mark's line, without the mark or list signs. */
  words: string;
  /** The line (from 0). */
  line: number;
}

/** The marks in a note, plain or linked to `rel`, in the order written: each with the words after it, up to the next
 *  mark or the end of its line. */
export function readMarks(text: string, rel?: string): VoiceMark[] {
  const out: VoiceMark[] = [];
  const esc = rel ? rel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : null;
  const any = new RegExp(
    `${esc ? `\\[\\[${esc}#((?:\\d{1,2}:)?\\d{2}:[0-5]\\d)(?:\\|[^\\]]*)?\\]\\]|` : ''}${PLAIN_MARK.source}`,
    'g',
  );
  text.split(/\r?\n/).forEach((line, i) => {
    const hits = [...line.matchAll(any)];
    hits.forEach((hit, k) => {
      const seconds = secondsOf(hit[1] ?? hit[2]);
      if (seconds === null) return;
      const from = (hit.index ?? 0) + hit[0].length;
      const to = k + 1 < hits.length ? hits[k + 1].index ?? line.length : line.length;
      const words = line
        .slice(from, to)
        .replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, '$1')
        .replace(/\[\[([^\]]*)\]\]/g, '$1')
        .replace(/^\s*(?:[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)?/, '')
        .trim();
      out.push({ seconds, words, line: i });
    });
  });
  return out;
}

/** Whether a line is waiting for its mark: empty, or only a list sign, with no mark yet. */
export function wantsMark(line: string): boolean {
  return /^\s*(?:[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)?$/.test(line);
}

/** The recording's file name: "Voice note 9 Dec 2026 10.41pm". */
export function voiceName(d: Date): string {
  const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()];
  const h = d.getHours() % 12 || 12;
  return `Voice note ${d.getDate()} ${month} ${d.getFullYear()} ${h}.${String(d.getMinutes()).padStart(2, '0')}${d.getHours() < 12 ? 'am' : 'pm'}`;
}

/** The recording a note's property names ("[[Attachments/x.weba]]" or a bare path). */
export function voiceRel(value: unknown): string | null {
  const v = Array.isArray(value) ? value[0] : value;
  if (typeof v !== 'string' || !v.trim()) return null;
  const m = /^\s*!?\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]\s*$/.exec(v);
  return (m ? m[1] : v).trim() || null;
}
