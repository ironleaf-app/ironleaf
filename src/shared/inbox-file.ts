// Where something in the Inbox may be filed: never into a private note, a finished project, or a note nobody has named or
// written in yet; what a new note made from it is called; and the reminder it becomes. Pure: no files. The filing itself
// is src/main/life.ts inbox:file, one tap at a time.
import { isFinished } from './finished';
import type { FilingTarget } from './inbox';
import { isPrivatePath } from './private';
import { parseWhen, reminderLine, reminderWords, repeatText } from './reminders';

/** A note still named Untitled (5 Nov 2026, one rule: the New button writes first, so a note nobody
 *  named yet is never a home for a capture). */
export const isUntitledNoteTitle = (title: string): boolean => /^untitled(\s|$)/i.test(String(title ?? '').trim());

/** A new note or doc's title made safe for a file: separators and marks become spaces, at most 80 characters, blank when
 *  nothing is left (the caller then falls back to the capture's first words, never Untitled). */
export function cleanFilingTitle(v: unknown): string {
  const t = String(v ?? '')
    .replace(/[\\/:*?"<>|#^[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[. ]+/, '')
    .slice(0, 80)
    .replace(/[.,;:!?—–-…\s]+$/, '')
    .trim();
  return t.length < 2 ? '' : t;
}

/** A private note: never a home (the one private rule, src/shared/private.ts). */
export const isPrivateTarget = (t: Pick<FilingTarget, 'path'>): boolean => isPrivatePath(t.path);

/** A finished project: never a home (src/shared/finished.ts, the one rule). */
export function isFinishedTarget(t: Pick<FilingTarget, 'kind' | 'path'>, vault: { projects: { path: string; name: string; status?: string; modified: number }[] }): boolean {
  if (t.kind !== 'project' || !t.path) return false;
  const p = vault.projects.find((x) => x.path === t.path);
  return !!p && isFinished(p.status);
}

/** A capture made into a reminder: its words at the moment they give, through the existing reminders: its line for
 *  Reminders.md and its moment in words. Null when the moment isn't understood or has passed: the capture stays in
 *  the Inbox, never filed blind. */
export function reminderLineFor(words: string, when: string | undefined, now: Date): { line: string; moment: string; timeGiven: boolean } | null {
  const said = String(when ?? '').trim();
  if (!said) return null;
  const at = parseWhen(said, now);
  if (!at || at.at.getTime() <= now.getTime()) return null;
  const text = String(words ?? '').replace(/⏰\uFE0F?/g, '').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return { line: reminderLine(text, at.at, at.repeat), moment: `${reminderWords(at.at, now)}${at.repeat ? `, repeating ${repeatText(at.repeat)}` : ''}`, timeGiven: at.timeGiven };
}
