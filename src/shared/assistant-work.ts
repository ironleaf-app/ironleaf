// SPDX-License-Identifier: AGPL-3.0-or-later
import { scanText } from './secret-scan';
import type { AssistantLook, WorkGroup, WorkItem, WorkPlace } from './assistant-work-types';
import type { Level } from './sensitivity';

/** Everything brought in lives here. */
export const ASSISTANT_FOLDER = 'Assistant work';
/** The end of a task an assistant asked for, in the Inbox: " — from your assistant Hermes". */
export const assistantTail = (name: string): string => ' — from your assistant ' + name.replace(/\s+/g, ' ').trim();
/** How the first test version ended them; still recognised. */
export const OLD_ASSISTANT_TAIL = ' — from Hermes';
export const isAssistantLine = (text: string): boolean => {
  const line = text.trimEnd();
  return line.endsWith(OLD_ASSISTANT_TAIL) || / — from your assistant \S.*$/u.test(line);
};

/** How private a level is, for "never below the folder's": Open, then Work-confidential, then the three about a
 *  person's own life, which are each as strict as the others. */
const strictness = (level: Level): number => (level === 'open' ? 0 : level === 'work' ? 1 : 2);
/** The level to write on something brought into a folder at `floor`: only one stricter than the folder's. Null when
 *  the folder's own level already says it (or says more), so nothing is written and nothing is ever lowered. */
export const levelAbove = (chosen: Level, floor: Level): Level | null => (strictness(chosen) > strictness(floor) ? chosen : null);
/** What a thing brought into a folder at `floor` ends up as. */
export const levelIn = (chosen: Level, floor: Level): Level => levelAbove(chosen, floor) ?? floor;

export function parseReport(text: string): { job: string; at: Date | null; answer: string } | null {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const response = lines.lastIndexOf('## Response');
  const answer = response < 0 ? '' : lines.slice(response + 1).join('\n').trim();
  if (!answer || /^\[SILENT\]/.test(answer)) return null;
  const prompt = lines.indexOf('## Prompt');
  const time = lines.slice(1, prompt < 0 ? response : Math.min(prompt, response))
    .find(line => line.startsWith('**Run Time:**'));
  const stamp = time?.match(/\d{4}-\d\d-\d\d \d\d:\d\d:\d\d/)?.[0];
  const at = stamp ? new Date(stamp.replace(' ', 'T')) : null;
  const job = lines[0].replace(/^# Cron Job:\s*/, '').trim();
  return { job: job || 'Report', at: at && Number.isFinite(+at) ? at : null, answer };
}

const words = (text: string) => text.match(/[\p{L}\p{N}]+/gu) ?? [];
const key = (text: string) => words(text).join('').toLowerCase();

export function mentions(text: string, groupName: string): boolean {
  const name = key(groupName);
  if (!name) return false;
  const short = name.replace(/(\p{L})20(\d{2})$/u, '$1$2');
  const source = words(text);
  const lower = source.map(word => word.toLowerCase());
  const parts = words(groupName).map(word => word.toLowerCase());
  // "Lantern Parade 2027" is lp-2027.
  const dated = /^(\p{L}{2,})(20\d{2})$/u.exec(name);
  for (const [index, word] of lower.entries()) {
    if (dated && lower[index + dated[1].length] === dated[2]) {
      const initials = source.slice(index, index + dated[1].length);
      if (initials.every(part => /^\p{Lu}\p{Ll}+/u.test(part))
        && initials.map(part => part[0]).join('').toLowerCase() === dated[1]) return true;
    }
    let joined = word;
    for (let next = index + 1; joined.length <= name.length; next++) {
      if (joined === name || joined === short) return true;
      if (next >= lower.length || !name.startsWith(joined) && !short.startsWith(joined)) break;
      joined += lower[next];
    }
    if (parts.length > 1 && parts.includes(word)) {
      const nearby = lower.slice(index, index + parts.length + 2);
      if (parts.every(part => nearby.includes(part))) return true;
    }
    if (/^\p{L}{3,}$/u.test(name)) {
      const initials = source.slice(index, index + name.length);
      if (initials.every(part => /^\p{Lu}\p{Ll}+/u.test(part))
        && initials.map(part => part[0]).join('').toLowerCase() === name) return true;
    }
  }
  return false;
}

const stopWords = new Set('a an and are as at be being by for from had has have in is it of on or that the this to was were will with update updates report latest'.split(' '));
function leadWords(lead: string): Set<string> {
  const undated = lead.toLowerCase().replace(/\b\d{1,4}[-/]\d{1,2}(?:[-/]\d{1,4})?\b/g, '');
  return new Set(words(undated).filter(word =>
    !/^(mon|tue|wed|thu|fri|sat|sun)(day)?$/.test(word) && !stopWords.has(word) && !/^\d+$|^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)(uary|ruary|ch|il|e|y|ust|tember|ober|ember)?$/.test(word)));
}

/** Is this about the same thing as a newer update? Two words in common, and half of the shorter lead; the project's
 *  own name doesn't count. */
export function olderLead(lead: string, newer: string, groupName = ''): boolean {
  const own = new Set(words(groupName).map(word => word.toLowerCase()));
  const a = new Set([...leadWords(lead)].filter(word => !own.has(word)));
  const b = new Set([...leadWords(newer)].filter(word => !own.has(word)));
  const common = [...a].filter(word => b.has(word)).length;
  return (common >= 2 || (common === 1 && a.size === 1 && b.size === 1)) && common * 2 >= Math.min(a.size, b.size);
}

export function asks(answer: string): string[] {
  return answer.split(/\r?\n/).flatMap(line => {
    const match = /^\s*(?:(?:[-+*]|\d+[.)])\s+)?(?:\*\*|__)?(?:Asked of you|Needs you|Waiting on you|Action for you)(?:\*\*|__)?\s*:(?:\*\*|__)?\s*(.+?)\s*$/i.exec(line);
    const words = match?.[1].replace(/(?:\*\*|__)$/, '').trim();
    return words ? [words] : [];
  }).slice(0, 20);
}

function redact(text: string): { words: string; secrets: number } {
  const findings = scanText(text);
  // The scanner can place a line-start label on the previous line.
  for (const match of text.matchAll(/^[ \t]*(?:password|passwd|passphrase|pwd|api[-_ ]?key|secret[-_ ]?key|access[-_ ]?token)\b[^\r\n]*/gim)) {
    for (const finding of scanText(match[0])) {
      const start = match.index + finding.start;
      const end = match.index + finding.end;
      if (!findings.some(item => item.start < end && start < item.end)) findings.push({ ...finding, start, end });
    }
  }
  for (const { start, end } of [...findings].sort((a, b) => b.start - a.start)) {
    text = text.slice(0, start) + '[left out]' + text.slice(end);
  }
  return { words: text, secrets: findings.length };
}

export function safeWords(md: string): { words: string; secrets: number } {
  const cleaned = redact(md.replace(/^\uFEFF?---[ \t]*\r?\n[\s\S]*?^(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/m,
    (block, offset: number) => offset === 0 ? '' : block));
  let fence = '';
  const result = cleaned.words.split(/\r?\n/).map(line => {
    const marker = /^([\s>]*)(`{3,}|~{3,})(.*)$/.exec(line);
    if (marker && !fence) {
      fence = marker[2];
      return marker[1] + fence + 'text';
    }
    if (fence) {
      if (marker && marker[2][0] === fence[0] && marker[2].length >= fence.length && !marker[3].trim()) fence = '';
      return line;
    }
    return line
      .replace(/((?:^|[>\s])(?:[-+*]|\d+[.)])\s+)\[[ xX]\](?:[ \t]+|$)/g, '$1')
      .replace(/!?\[\[([^\]\n]+)\]\]/g, (_, label: string) => label.split('|').at(-1) ?? '')
      .replace(/!?\[([^\]\n]*)\]\(\s*<?secret:[^\n)]*\)/gi, '')
      .replace(/!?\[([^\]\n]*)\](?:\((?:[^()\n]|\([^()\n]*\))*\)|\[[^\]\n]*\])/g, '$1')
      .replace(/^\s*\[[^\]\n]+\]:.*$/, '')
      .replace(/<secret:[^>]*>/gi, '')
      // A tag, shown as words. A link, an email address and "a < b" stay as they were written.
      .replace(/<(?=[a-z/!?])/gi, '&lt;')
      .replace(/\[(?=\[)/g, '[ ');
  });
  if (fence) result.push(fence);
  return { words: result.join('\n'), secrets: cleaned.secrets };
}

/** A name that is safe as one part of a vault path on every system: no hidden (leading dot) or reserved names, nothing
 *  Windows refuses, and short. */
export function safeName(text: string, max = 80): string {
  let name = text.replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g, ' ').trim().replace(/^[.\s]+/, '').slice(0, max).trimEnd().replace(/[. ]+$/, '');
  if (/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(name)) name = '_' + name;
  return name || 'Untitled';
}

/** The longest vault path written, so the vault's own folder can be deep and the whole stays well under Windows' 260. */
export const MAX_PATH = 160;
/** A vault path cut to MAX_PATH: the file's name first (its extension kept), then each folder's. */
export function fitPath(rel: string, max = MAX_PATH): string {
  if (rel.length <= max) return rel;
  const parts = rel.split('/');
  const last = parts.pop()!;
  const dot = last.lastIndexOf('.');
  const ext = dot > 0 && last.length - dot <= 6 ? last.slice(dot) : '';
  const stem = last.slice(0, last.length - ext.length);
  const trim = (part: string, length: number) => part.slice(0, Math.max(1, length)).trimEnd().replace(/[. ]+$/, '') || '_';
  const over = rel.length - max;
  const short = trim(stem, Math.max(24, stem.length - over));
  const folders = parts.map(part => (parts.join('/').length + 1 + short.length + ext.length > max ? trim(part, 32) : part));
  return [...folders, short + ext].join('/');
}

/** A file as listed. `text` is there for the notes and tables read at look time; a Word, Excel, PowerPoint or PDF file is
 *  only read when it is brought in. */
interface SourceFile { path: string; mtime: number; hash: string; size?: number; text?: string }
interface Update { lead: string; answer: string; when: string; time: number; older?: boolean }
interface Group extends Omit<WorkGroup, 'suggested' | 'place'> { aliases: Set<string>; updatesList: Update[]; folder: string }
/** One entry of an Updates note: its heading and when line (how it is known again), and all of it. */
export interface UpdateEntry { head: string; text: string; time: number; older: boolean }
export interface WorkNote {
  group: string; path: string; kind: WorkItem['kind']; name: string; when: number; words?: string; source?: string; secrets: number;
  /** The group's own folder, inside Assistant work/<name>. */
  folder: string;
  /** A file's size as listed. */
  size?: number;
  /** A Word, Excel, PowerPoint or PDF file: not checked for passwords. */
  unchecked?: boolean;
  /** An Updates note's entries, newest first, the older ones last. */
  entries?: UpdateEntry[];
}
/** How a folder an assistant writes to is laid out: Hermes's own (reports in cron/output, files in
 *  work/<area>/<project>), or any folder, where each folder inside is a group. */
export type Layout = 'hermes' | 'folder';
/** The group for what sits in the top of a folder of the second kind. */
export const MAIN_GROUP = 'Main folder';
const dateWords = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
const timeWords = new Intl.DateTimeFormat('en-AU', { hour: 'numeric', minute: '2-digit', hour12: true });
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** An Updates note's when line ("10 Dec 2026, 3:09 pm") as a time; NaN when it isn't one. */
export function parseWhen(line: string): number {
  const m = /^(\d{1,2}) (\p{L}{3})\p{L}*\.? (\d{4}), (\d{1,2}):(\d\d)\s?([ap])\.?m\.?$/iu.exec(line.trim());
  const month = m ? MONTHS.indexOf(m[2].toLowerCase()) : -1;
  if (!m || month < 0) return NaN;
  const hour = (Number(m[4]) % 12) + (m[6].toLowerCase() === 'p' ? 12 : 0);
  return new Date(Number(m[3]), month, Number(m[1]), hour, Number(m[5])).getTime();
}

/** The entries an Updates note has now: each "### " heading followed, after a blank line, by its when line. */
function entriesIn(text: string): { at: number; head: string; time: number; older: boolean }[] {
  const out: { at: number; head: string; time: number; older: boolean }[] = [];
  const older = /^## Older[ \t]*$/m.exec(text)?.index ?? Infinity;
  for (const m of text.matchAll(/^### [^\n]*\n\n([^\n]*)$/gm)) {
    const time = parseWhen(m[1]);
    if (Number.isFinite(time)) out.push({ at: m.index, head: m[0], time, older: m.index > older });
  }
  return out;
}

/** What an Updates note says now, with only the entries it doesn't have yet added, each in its place by time: the
 *  person's own words and edits stay, and a shorter look never takes anything away. */
export function mergeUpdates(existing: string, entries: UpdateEntry[]): { text: string; added: number } {
  const crlf = existing.includes('\r\n');
  let text = existing.replace(/\r\n/g, '\n');
  let added = 0;
  for (const entry of entries) {
    if (text.includes(entry.head)) continue;
    const have = entriesIn(text);
    const olderAt = /^## Older[ \t]*$/m.exec(text);
    const before = have.find(one => one.older === entry.older && one.time < entry.time);
    if (before) text = text.slice(0, before.at) + entry.text + '\n\n' + text.slice(before.at);
    else if (!entry.older && olderAt) text = text.slice(0, olderAt.index) + entry.text + '\n\n' + text.slice(olderAt.index);
    else {
      const end = text.replace(/\s+$/, '');
      text = end + '\n\n' + (entry.older && !olderAt ? '## Older\n\n' : '') + entry.text + '\n';
    }
    added++;
  }
  return { text: added && crlf ? text.replace(/\n/g, '\r\n') : added ? text : existing, added };
}
const dayKey = (date: Date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()]
  .map((part, i) => String(part).padStart(i ? 2 : 4, '0')).join('-');
const shortLead = (text: string) => {
  const first = plainLine(text).split(/\s+—\s+|:\s+/)[0];
  return first.length > 100 ? first.slice(0, 100).replace(/\s+\S*$/, '') : first;
};
/** Where a group looks like it belongs, best first: a folder of its name, then one its words keep naming. */
export function rankPlaces(names: string[], area: string, text: string, places: WorkPlace[]): { path: string; score: number }[] {
  const one = (word: string) => word.toLowerCase().replace(/(?<=\p{L}{3})s$/u, '');
  const telling = (value: string) => words(value).map(one).filter(word => word.length > 2 && !stopWords.has(word) && !/^\d+$/.test(word));
  const named = names.filter(name => !generic.test(name));
  const own = new Set(named.flatMap(telling));
  const scored = places.map(({ path, project }) => {
    const name = path.split('/').at(-1)!;
    const inside = path.toLowerCase().split('/');
    let score = 0;
    if (named.some(alias => !ordinary.test(alias) && (mentions(name, alias) || mentions(alias, name)))) score += 12;
    else if (named.some(alias => one(key(alias)) === one(key(name)))) score += 8;
    score += 4 * [...new Set(telling(name))].filter(part => own.has(part)).length;
    // A project named in the words: its name, or what it has in brackets ("Roof (Hillside Ltd)").
    if (project && !score) {
      const called = [name.replace(/\([^)]*\)/g, ' '), ...[...name.matchAll(/\(([^)]*)\)/g)].map(match => match[1])].map(value => value.trim());
      if (called.some(value => words(value).length > 1 ? mentions(text, value) : /^\p{Lu}\p{L}{4,}$/u.test(value) && mentions(text, value))) score += 6;
    }
    if (score && project) score += 1;
    if (inside.includes(area)) score += score ? 2 : inside.length === 1 ? 3 : 0;
    return { path, score };
  });
  return scored.filter(place => place.score > 0)
    .sort((a, b) => b.score - a.score || a.path.length - b.path.length || a.path.localeCompare(b.path)).slice(0, 4);
}

/** The one place it plainly belongs in, or '' when it's a guess. */
export const surePlace = (ranked: { path: string; score: number }[]): string =>
  ranked[0] && ranked[0].score >= 12 && ranked[0].score - (ranked[1]?.score ?? 0) >= 4 ? ranked[0].path : '';

/** Folder names that say nothing about where a thing belongs. */
const generic = /^(reports?|files?|docs?|notes?|other|misc|archive|general|drafts?|admin|images|logs?|workflows?)$/i;
/** Folder names too ordinary to go by: "logs" in a sentence isn't the logs folder. */
const ordinary = /^(logs?|audits?|brand|workflows?|docs?|files?|notes?|reports?|misc|archive|images|drafts?|admin|general|other|finances?|finance-notes)$/i;
const topBullet = /^(?:[-+*]|\d+[.)])\s+/;
const boldLead = /^(\*\*|__)(.+?)\1/;
const whenWords = (at: Date) => dateWords.format(at) + ', ' + timeWords.format(at).replace(/\s/g, ' ');

/** A folder's name as a person would write it: "lp-2027" is "LP 2027", "shop-fit" is "Shop Fit", "kit" is "Kit". */
export function showName(folder: string): string {
  const out = folder.replace(/(\p{L})(20\d\d)$/u, '$1 $2').split(/[-_\s]+/).filter(Boolean)
    .map(word => word.length <= 2 || (word.length <= 4 && !/[aeiouy\d]/i.test(word))
      ? Array.from(word, c => c.toUpperCase()).join('')
      : word[0].toUpperCase() + word.slice(1)).join(' ');
  return out || folder;
}
const plainLine = (line: string) => line.replace(/^[\s>#*+-]+/, '').replace(/\*\*|__|`/g, '').trim();

export function buildWork(files: SourceFile[], places: WorkPlace[], since: number, workPaths: string[] = [], layout: Layout = 'hermes') {
  const flat = layout === 'folder';
  const areas = new Map<string, AssistantLook['areas'][number]>();
  const groups = new Map<string, Group>();
  const notes: WorkNote[] = [];
  const requests: { group: string; words: string }[] = [];
  const updateRequests: { update: Update; group: string }[] = [];
  const seenFiles = new Set<string>();
  const areaFolders = new Map<string, string>();
  const groupFolders = new Map<string, string>();
  const reportNotes = new Map<string, { note: WorkNote; answers: string[] }>();
  const reports: (NonNullable<ReturnType<typeof parseReport>> & { time: number })[] = [];
  let silent = 0;
  let unchecked = 0;
  const uniqueFolder = (name: string, id: string, used: Map<string, string>, parent = '') => {
    let folder = safeName(name);
    for (let n = 2; used.has(parent + folder.toLowerCase()) && used.get(parent + folder.toLowerCase()) !== id; n++) {
      folder = safeName(name, 70) + ' (' + n + ')';
    }
    used.set(parent + folder.toLowerCase(), id);
    return folder;
  };
  const areaFor = (id: string) => {
    if (!areas.has(id)) {
      areas.set(id, { id, name: flat ? '' : showName(id), reports: 0, files: 0 });
    }
    return areas.get(id)!;
  };
  const groupFor = (area: string, name: string, isReports = false) => {
    const id = JSON.stringify([area, isReports ? null : key(name) || name.toLowerCase()]);
    let group = groups.get(id);
    if (!group) {
      // Any folder: its own names, as written. Hermes: "lp-2027" is LP 2027, inside its area.
      const shown = flat ? (isReports ? MAIN_GROUP : safeName(name)) : showName(name);
      const parent = flat ? '' : uniqueFolder(areaFor(area).name, area, areaFolders) + '/';
      if (flat) areaFor(area);
      else groupFolders.set(parent + 'reports', JSON.stringify([area, null]));
      const folder = parent + uniqueFolder(shown, id, groupFolders, parent);
      group = { id, area, name: shown, folder, aliases: new Set(), updates: 0, reports: 0, files: 0, updatesList: [] };
      groups.set(id, group);
    }
    group.aliases.add(name);
    return group;
  };
  for (const project of workPaths) {
    if (flat) {
      groupFor('', project);
      continue;
    }
    const [, area, group] = project.split('/');
    if (group) groupFor(area.toLowerCase(), group);
    else areaFor(area.toLowerCase());
  }
  for (const file of [...files].sort((a, b) => b.mtime - a.mtime || a.path.localeCompare(b.path))) {
    if (!flat && file.path.startsWith('cron/')) {
      const report = parseReport(file.text ?? '');
      if (!report) silent++;
      else {
        const time = report.at?.getTime() ?? file.mtime;
        if (time >= since) reports.push({ ...report, time });
      }
      continue;
    }
    if (file.mtime < since) continue;
    const [areaName, ...parts] = flat ? ['', ...file.path.split('/')] : file.path.split('/').slice(1);
    const area = areaFor(areaName.toLowerCase());
    const group = groupFor(area.id, parts.length > 1 ? parts[0] : 'Reports', parts.length === 1);
    if (seenFiles.has(file.hash)) continue;
    seenFiles.add(file.hash);
    area.files++;
    group.files++;
    const original = parts.at(-1)!;
    const extension = original.slice(original.lastIndexOf('.'));
    const name = safeName(original.slice(0, -extension.length)) + extension;
    if (/\.md$/i.test(file.path)) {
      const safe = safeWords(file.text ?? '');
      notes.push({ group: group.id, folder: group.folder, kind: 'note', name: name.replace(/\.md$/i, ''), when: file.mtime, path: group.folder + '/' + name.replace(/\.md$/i, '') + '.md', ...safe });
    } else {
      const csv = /\.csv$/i.test(file.path);
      if (!csv) unchecked++;
      const safe = csv ? redact(file.text ?? '') : undefined;
      notes.push({ group: group.id, folder: group.folder, kind: 'file', name, when: file.mtime, path: group.folder + '/Files/' + name, source: file.path,
        size: file.size, unchecked: !csv, words: safe?.words, secrets: safe?.secrets ?? 0 });
    }
  }

  const newest = new Set<string>();
  for (const report of reports.sort((a, b) => b.time - a.time)) {
    const job = report.job.toLowerCase();
    const first = !newest.has(job);
    newest.add(job);
    const firstWord = report.job.split(/\s+/)[0].replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').toLowerCase();
    const area = areaFor(areas.has(firstWord) ? firstWord : 'other');
    const all = groupFor(area.id, 'Reports', true);
    const candidates = [...groups.values()].filter(group => group.area === area.id && group !== all && ![...group.aliases].some(alias => ordinary.test(alias)));
    const matching = (text: string) => candidates.filter(group => [...group.aliases].some(alias => mentions(text, alias)));
    const safe = safeWords(report.answer);
    const title = safeWords(report.job).words.replace(/\n/g, ' ');
    const date = new Date(report.time);
    const when = whenWords(date);
    const reportId = JSON.stringify([area.id, job, dayKey(date)]);
    let day = reportNotes.get(reportId);
    if (!day) {
      const note: WorkNote = { group: all.id, folder: all.folder, kind: 'report', name: title, when: report.time, path: all.folder + '/' + dayKey(date) + ' ' + safeName(title) + '.md', secrets: 0 };
      day = { note, answers: [] };
      reportNotes.set(reportId, day);
    }
    area.reports++;
    all.reports++;
    day.note.secrets += safe.secrets;
    day.answers.push('### ' + when + '\n\n' + safe.words);
    const sections: { lead: string; lines: string[] }[] = [];
    const outside: string[] = [];
    let insideFence = false;
    let section: (typeof sections)[number] | undefined;
    const lines = safe.words.split('\n');
    const bullets = lines.flatMap(line => topBullet.test(line) ? [line.replace(topBullet, '')] : []);
    const anyBold = bullets.some(text => boldLead.test(text));
    for (const line of lines) {
      const bullet = !insideFence && topBullet.exec(line);
      if (bullet) {
        const text = line.slice(bullet[0].length);
        // A list with no bold leads is still a list of separate things: each one's lead is its first few words.
        const lead = boldLead.exec(text)?.[2] ?? (!anyBold && bullets.length > 1 ? shortLead(text) : '');
        section = lead ? { lead: lead.replace(/:$/, ''), lines: [] } : undefined;
        if (section) sections.push(section);
      } else if (!insideFence && /^\S/.test(line)) {
        section = undefined;
      }
      (section?.lines ?? outside).push(line);
      if (/^\s*(?:`{3,}|~{3,})/.test(line)) insideFence = !insideFence;
    }
    const add = (group: Group, lead: string, answer: string) => {
      const update: Update = { lead, answer, when, time: report.time };
      if (group.updatesList.some(item => item.time > update.time && olderLead(lead, item.lead, area.name + ' ' + group.name))) update.older = true;
      group.updatesList.push(update);
      if (first && !update.older) updateRequests.push({ update, group: group.id });
    };
    const byJob = matching(report.job);
    // A job about one project: the whole report is that project's update.
    if (!sections.length || byJob.length === 1) {
      const match = byJob.length === 1 ? byJob : matching(safe.words.slice(0, 400));
      if (match.length === 1) add(match[0], byJob.length === 1 ? title : shortLead(safe.words.split('\n').find(line => plainLine(line)) ?? title), safe.words);
      else if (first) updateRequests.push({ update: { lead: title, answer: safe.words, when, time: report.time }, group: all.id });
    } else {
      if (first) updateRequests.push({ update: { lead: title, answer: outside.join('\n'), when, time: report.time }, group: all.id });
      for (const section of sections) {
        const answer = section.lines.join('\n').trim();
        const byLead = matching(section.lead);
        const match = byLead.length === 1 ? byLead : matching(answer);
        if (match.length === 1) add(match[0], section.lead, answer);
        else if (first) updateRequests.push({ update: { lead: section.lead, answer, when, time: report.time }, group: all.id });
      }
    }
  }
  for (const { note, answers } of reportNotes.values()) notes.push({ ...note, words: answers.join('\n\n') });
  for (const { update, group } of updateRequests) {
    for (const words of asks(update.answer)) requests.push({ group, words });
  }
  for (const group of groups.values()) {
    group.updates = group.updatesList.length;
    if (!group.updates) continue;
    const entry = (item: Update): UpdateEntry => {
      // A lead on one line, so the entry is known again by its heading.
      const head = '### ' + item.lead.replace(/\s+/g, ' ').trim() + '\n\n' + item.when;
      return { head, text: head + '\n\n' + item.answer, time: item.time, older: !!item.older };
    };
    const entries = [...group.updatesList.filter(item => !item.older), ...group.updatesList.filter(item => item.older)].map(entry);
    const older = entries.filter(item => item.older);
    const current = entries.filter(item => !item.older).map(item => item.text).join('\n\n');
    notes.unshift({ group: group.id, folder: group.folder, kind: 'updates', name: group.name + ' updates', when: Math.max(...group.updatesList.map(item => item.time)), path: group.folder + '/Updates.md',
      words: current + (older.length ? '\n\n## Older\n\n' + older.map(item => item.text).join('\n\n') : ''), secrets: 0, entries });
  }
  const usedPaths = new Set<string>();
  for (const note of notes) {
    note.path = fitPath(note.path);
    const original = note.path;
    for (let n = 2; usedPaths.has(note.path.toLowerCase()); n++) {
      note.path = original.replace(/(\.[^./]+)$/, ' (' + n + ')$1');
    }
    usedPaths.add(note.path.toLowerCase());
  }
  const here = new Set(notes.map(note => note.group));
  const areaOrder = [...areas.keys()];
  return {
    areas: [...areas.values()].filter(area => [...groups.values()].some(group => group.area === area.id && here.has(group.id))),
    groups: [...groups.values()].filter(group => here.has(group.id))
      .sort((a, b) => areaOrder.indexOf(a.area) - areaOrder.indexOf(b.area) || Number(a.name === 'Reports') - Number(b.name === 'Reports') || a.name.localeCompare(b.name)).map(({ id, area, name, updates, reports, files, aliases }): WorkGroup => {
      const text = notes.filter(note => note.group === id).map(note => note.name + ' ' + (note.words ?? '').slice(0, 4000)).join(' ');
      const ranked = rankPlaces([...aliases], area, text, places);
      return { id, area, name, updates, reports, files, suggested: ranked.map(place => place.path), place: surePlace(ranked) };
    }),
    notes, requests, silent, unchecked,
  };
}
