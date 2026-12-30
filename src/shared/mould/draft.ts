// SPDX-License-Identifier: AGPL-3.0-or-later
// A page being taken apart and put back together, and the other notes it touches while that is done. Nothing is written
// until it is kept: every change is a step that can be taken back, and what was there first is always at hand. Pure.

import { followed as follow, homesOf } from './follow';
import { safeName as safeFileName } from '../project-file';
import { readyPart } from './catalog';
import { lostLines } from './lost';
import { bitsOf, sorted, without, wordsOfPile, type Pile } from './bits';
import { boldLine } from './bold';
import { asLines } from '../free-page';
import { mergeEdits } from '../merge-text';
import { insideOf, newId, partLines, piecesOf, readPage, wordsIn, writePage, type Page, type Part } from './page';
import { isLong, paragraphsOf, sentences, turn, type Shape } from './turn';
import { fresh, likeThat, rankOf, remake, WHOLES, type Remade } from './whole';

export interface OtherNote {
  /** Its words before, or null when it is made here. */
  was: string | null;
  text: string;
}
export interface Draft {
  path: string;
  title: string;
  was: string;
  page: Page;
  /** Notes made or added to along the way, by path. */
  others: Record<string, OtherNote>;
  /** Parts taken off the page: kept as notes in the bin when this is kept. */
  binned: Part[];
}

export type Step =
  | { op: 'move'; id: string; before: string | null }
  | { op: 'rename'; id: string; title: string }
  | { op: 'add'; part: string; before: string | null }
  /** `over`: the words it was written over, so what is written there meanwhile isn't lost. */
  | { op: 'write'; id: string; text: string; over?: string }
  /** `instead`: words on the page that it says again, which go to the bin as they were. */
  | { op: 'new'; title: string; text: string; before: string | null; instead?: string[] }
  | { op: 'turn'; id: string; to: Shape }
  | { op: 'under'; id: string }
  | { op: 'apart'; id: string }
  | { op: 'own'; id: string; project?: boolean }
  | { op: 'send'; id: string; to: string; text: string; leave?: boolean }
  | { op: 'bring'; from: string; title: string; text: string; before: string | null }
  | { op: 'drop'; id: string }
  | { op: 'whole'; to: string }
  | { op: 'like'; text: string }
  | { op: 'scatter' }
  | { op: 'join'; id: string; to: string }
  | { op: 'heads'; id: string }
  /** Numbered bits of the page put under headings (./bits). */
  | { op: 'sort'; into: Pile[] }
  | { op: 'tidy'; id: string; what: 'blank' | 'long' };

export const startDraft = (path: string, text: string): Draft => ({ path, title: path.split('/').pop()!.replace(/\.md$/i, ''), was: text, page: readPage(asLines(text)), others: {}, binned: [] });
export const draftText = (d: Draft): string => writePage(d.page);
/** What was written and is now on no page, in no other note and not in the bin. */
export const lostFrom = (d: Draft): string[] =>
  lostLines([asLines(d.was), ...Object.values(d.others).map((o) => o.was ?? '')].join('\n'), [draftText(d), ...Object.values(d.others).map((o) => o.text), ...d.binned.map((p) => partLines(p).join('\n'))]);

const spaced = (lines: readonly string[]): string[] => {
  const own = lines.join('\n').trim();
  return own ? ['', ...own.split('\n'), ''] : ['', ''];
};
export const EMPTY_POINT = /^\s*(?:[-*+]|\d+[.)])\s*(?:\[[ xX]\]\s*)?$/;
/** A long paragraph as short ones, every few sentences, with not a word changed. */
const shorter = (lines: readonly string[]): string[] => {
  const out: string[] = [];
  for (const p of paragraphsOf(lines)) {
    if (!isLong(p)) {
      out.push(...p.own);
      continue;
    }
    let own: string[] = [];
    const all = sentences(p.own.join(' '));
    all.forEach((s, i) => {
      own.push(s);
      if ((own.length < 3 && wordsIn(own) < 55) || i === all.length - 1 || (all.length - i === 2 && own.length < 4)) return;
      out.push(own.join(' '), '');
      own = [];
    });
    out.push(own.join(' '));
  }
  return out;
};
/** Lines wholly in bold, a gap over them and words under them: headings in all but name. Where they stand. */
export function boldHeads(lines: readonly string[]): number[] {
  const inside = insideOf(lines);
  return lines.flatMap((l, i) => (!inside[i] && boldLine(l) !== null && !(lines[i - 1] ?? '').trim() && lines.slice(i + 1).some((x) => x.trim()) ? [i] : []));
}
/** Every heading in some lines moved down (or up) by `by`, never past the sixth. */
export function ranked(lines: readonly string[], by: number): string[] {
  let fence = '';
  return lines.map((l) => {
    const mark = /^\s*(`{3,}|~{3,})/.exec(l)?.[1];
    if (mark) {
      if (!fence) fence = mark;
      else if (mark[0] === fence[0] && mark.length >= fence.length) fence = '';
      return l;
    }
    const m = fence ? null : /^(#{1,6})(\s+.*)$/.exec(l);
    return m ? `${'#'.repeat(Math.min(6, Math.max(1, m[1].length + by)))}${m[2]}` : l;
  });
}

const placeOf = (parts: readonly Part[], before: string | null): number => {
  const i = before === null ? -1 : parts.findIndex((p) => p.id === before);
  return i < 0 ? parts.length : i;
};
const folderOf = (path: string): string => path.split('/').slice(0, -1).join('/');
/** A note's path that nothing here has taken. */
function freePath(d: Draft, folder: string, title: string, taken: (path: string) => boolean): string {
  const base = safeFileName(title) || 'Part';
  for (let n = 1; ; n++) {
    const p = `${folder ? `${folder}/` : ''}${base}${n > 1 ? ` ${n}` : ''}.md`;
    if (p !== d.path && !d.others[p] && !taken(p)) return p;
  }
}

export interface Around {
  today: string;
  /** Whether a note is already there. */
  taken(path: string): boolean;
  /** Where projects are kept. */
  projects: string;
}

const nameOf = (path: string): string => path.split('/').pop()!.replace(/\.md$/i, '');
/** Links in the page to a heading, following it to its new name or its new home. */
const relinked = (page: Page, from: string, to: string): Page => {
  const at = `[[#${from}`;
  const each = (lines: string[]) => (lines.some((l) => l.includes(at)) ? lines.map((l) => l.replaceAll(`${at}]]`, `[[${to}]]`).replaceAll(`${at}|`, `[[${to}|`)) : lines);
  return { ...page, top: each(page.top), parts: page.parts.map((p) => ({ ...p, body: each(p.body) })) };
};

const followed = (r: Remade): Page => r.moved.filter((m) => m.from).reduce((p, m) => relinked(p, m.from, `#${m.to}`), r.page);

/** A step with what it was made over, so it can be taken again on a page somebody has written in since. */
export function based(d: Draft, s: Step): Step {
  if (s.op === 'sort') {
    const bits = bitsOf(d.page);
    return { ...s, into: s.into.map((p) => (p.words ? p : { ...p, words: wordsOfPile(bits, p.take) })) };
  }
  if (s.op !== 'write') return s;
  const lines = s.id === 'top' ? d.page.top : d.page.parts.find((p) => p.id === s.id)?.body;
  return lines ? { ...s, over: lines.join('\n').trim() } : s;
}
/** One step taken; null when it can't be. */
export function take(d: Draft, s: Step, on: Around): Draft | null {
  const { page } = d;
  const { parts } = page;
  const at = 'id' in s ? parts.findIndex((p) => p.id === s.id) : -1;
  const part = parts[at];
  if ('id' in s && !part && !(s.id === 'top' && (s.op === 'turn' || s.op === 'write' || s.op === 'heads' || s.op === 'tidy'))) return null;
  const put = (next: Partial<Page>, more: Partial<Draft> = {}): Draft => ({ ...d, page: { ...page, ...next }, ...more });
  const swap = (p: Partial<Part>): Draft => put({ parts: parts.map((x, i) => (i === at ? { ...x, ...p } : x)) });
  const ids = parts.map((p) => p.id);
  switch (s.op) {
    case 'join': {
      const to = parts.find((p) => p.id === s.to);
      if (!to || to === part) return null;
      const own = ranked(part.body, to.level - part.level);
      return put({ parts: parts.filter((p) => p !== part).map((p) => (p === to ? { ...p, body: [...spaced(p.body).slice(0, -1), ...spaced(own)] } : p)) });
    }
    case 'heads': {
      const lines = s.id === 'top' ? page.top : part.body;
      const at_ = new Set(boldHeads(lines));
      if (!at_.size) return null;
      const mark = '#'.repeat(Math.min(6, s.id === 'top' ? rankOf(page) : part.level + 1));
      const body = lines.map((l, i) => (at_.has(i) ? `${mark} ${boldLine(l)}` : l));
      if (s.id !== 'top') return swap({ body });
      return { ...d, page: readPage(writePage({ ...page, top: body })) };
    }
    case 'move': {
      if (s.before === s.id) return null;
      const rest = parts.filter((p) => p !== part);
      const to = placeOf(rest, s.before);
      return to === at ? null : put({ parts: [...rest.slice(0, to), part, ...rest.slice(to)] });
    }
    case 'rename': {
      const title = s.title.replace(/\s+/g, ' ').trim();
      if (!title || title === part.title) return null;
      // Gone to a note of its own a moment ago: the note takes the name too.
      const made = Object.keys(d.others).find((p) => d.others[p].was === null && part.body.join('\n').trim().endsWith(`of its own: [[${nameOf(p)}]]`));
      if (made) {
        const { [made]: own, ...others } = d.others;
        const path = freePath(d, folderOf(made), title, on.taken);
        const next = swap({ title, body: part.body.map((l) => l.replace(`[[${nameOf(made)}]]`, () => `[[${nameOf(path)}]]`)) });
        return { ...next, others: { ...others, [path]: { ...own, text: own.text.replace(/^# .*$/m, () => `# ${title}`) } } };
      }
      const next = swap({ title });
      return { ...next, page: relinked(next.page, part.title, `#${title}`) };
    }
    case 'add': {
      const ready = readyPart(s.part);
      if (!ready) return null;
      const to = placeOf(parts, s.before);
      return put({ parts: [...parts.slice(0, to), fresh(ready, rankOf(page), on.today, ids), ...parts.slice(to)] });
    }
    case 'new': {
      const title = s.title.replace(/\s+/g, ' ').trim();
      if (!title) return null;
      const out = s.instead?.length ? without(page, s.instead) : null;
      const now = out?.page ?? page;
      const to = placeOf(now.parts, s.before);
      const own: Part = { id: newId(title, ids), title, level: rankOf(page), body: ranked(spaced(s.text.split('\n')), 0) };
      return { ...d, page: { ...now, parts: [...now.parts.slice(0, to), own, ...now.parts.slice(to)] }, ...(out?.gone.length ? { binned: [...d.binned, { id: `${own.id}-was`, title: `${title}, as it was written`, level: 2, body: out.gone }] } : {}) };
    }
    case 'write': {
      const now = (s.id === 'top' ? page.top : part.body).join('\n').trim();
      const moved = s.over !== undefined && s.over !== now;
      // Written in both places at once: what is there stays, and what was written here follows it.
      const both = () => {
        const had = new Set([...s.over!.split('\n'), ...now.split('\n')].map((l) => l.trim()));
        const mine = s.text.split('\n').filter((l) => l.trim() && !had.has(l.trim()));
        return mine.length ? `${now}\n\n${mine.join('\n')}` : now;
      };
      const text = moved ? (mergeEdits(`${s.over}\n`, `${s.text.trim()}\n`, `${now}\n`) ?? both()) : s.text;
      return s.id === 'top' ? put({ top: spaced(text.split('\n')) }) : swap({ body: spaced(text.split('\n')) });
    }
    case 'tidy': {
      const was = s.id === 'top' ? page.top : part.body;
      const body = s.what === 'blank' ? was.filter((l) => !EMPTY_POINT.test(l)) : shorter(was);
      return body.length === was.length ? null : s.id === 'top' ? put({ top: body }) : swap({ body });
    }
    case 'turn': {
      const body = turn(s.id === 'top' ? page.top : part.body, s.to);
      return body && (s.id === 'top' ? put({ top: body }) : swap({ body }));
    }
    case 'under': {
      const over = parts[at - 1];
      if (!over) return null;
      const own = ranked(partLines(part), 1);
      return put({ parts: parts.flatMap((p, i) => (i === at ? [] : [i === at - 1 ? { ...p, body: [...spaced(p.body).slice(0, -1), '', ...own] } : p])) });
    }
    case 'apart': {
      const inner = readPage(['', ...part.body].join('\n'));
      if (!inner.parts.length) return null;
      const up = part.level - inner.parts[0].level;
      const names = [...ids];
      const own = inner.parts.map((p): Part => {
        const id = newId(p.title, names);
        names.push(id);
        return { id, title: p.title, level: part.level, body: ranked(p.body, up) };
      });
      const lead = inner.top.join('\n').trim();
      return put({ parts: [...parts.slice(0, at), ...(lead ? [{ ...part, body: spaced(lead.split('\n')) }] : [{ ...part, body: ['', ''] }]), ...own, ...parts.slice(at + 1)] });
    }
    case 'own': {
      const folder = s.project ? `${on.projects}/${safeFileName(part.title) || 'Project'}` : folderOf(d.path);
      const path = freePath(d, folder, part.title, on.taken);
      const up = ranked(part.body, 1 - part.level).join('\n').trim();
      const text = s.project ? `---\ntype: project\nstatus: planning\n---\n\n${/^##\s/m.test(up) && !/^[^#\n]/.test(up) ? '' : '## Summary\n\n'}${up}\n\nFrom [[${d.title}]].\n` : `# ${part.title}\n\n${up}\n\nFrom [[${d.title}]].\n`;
      const next = put({ parts: parts.map((p, i) => (i === at ? { ...p, body: ['', `Now a ${s.project ? 'project' : 'note'} of its own: [[${nameOf(path)}]]`, ''] } : p)) }, { others: { ...d.others, [path]: { was: null, text } } });
      return next;
    }
    case 'send': {
      if (s.to === d.path) return null;
      const there = d.others[s.to];
      const to = readPage(there?.text ?? s.text);
      const level = rankOf(to);
      const same = to.parts.findIndex((p) => p.title.trim().toLowerCase() === part.title.trim().toLowerCase());
      const body = ranked(part.body, level - part.level);
      // Under the same name there it carries on from what is there; else it is a part of its own at the end.
      to.parts = same >= 0 ? to.parts.map((p, i) => (i === same ? { ...p, body: [...spaced(p.body).slice(0, -1), '', ...spaced(body).slice(1)] } : p)) : [...to.parts, { id: newId(part.title, to.parts.map((p) => p.id)), title: part.title, level, body: spaced(body) }];
      const others = { ...d.others, [s.to]: { was: there ? there.was : s.text, text: writePage(to) } };
      const next = s.leave ? swap({ body: ['', `Now in [[${nameOf(s.to)}#${part.title}]]`, ''] }) : put({ parts: parts.filter((p) => p !== part) });
      return { ...next, page: s.leave ? next.page : relinked(next.page, part.title, `${nameOf(s.to)}#${part.title}`), others };
    }
    case 'bring': {
      const from = readPage(s.text);
      const level = rankOf(page);
      const inner = writePage({ ...from, front: [], name: null });
      const own = readPage(inner).parts.length ? ranked(inner.split('\n'), level + 1 - (from.parts[0]?.level ?? 2)) : inner.split('\n');
      const to = placeOf(parts, s.before);
      return put({ parts: [...parts.slice(0, to), { id: newId(s.title, ids), title: s.title, level, body: spaced([...own.join('\n').trim().split('\n'), '', `From [[${nameOf(s.from)}]].`]) }, ...parts.slice(to)] });
    }
    case 'drop':
      return put({ parts: parts.filter((p) => p !== part) }, { binned: [...d.binned, part] });
    case 'sort': {
      const next = sorted(page, s.into, rankOf(page));
      return next && { ...d, page: next };
    }
    case 'whole': {
      const w = WHOLES.find((x) => x.id === s.to);
      return w ? { ...d, page: followed(remake(page, w, on.today)) } : null;
    }
    case 'like':
      return { ...d, page: followed(likeThat(page, readPage(s.text))) };
    case 'scatter': {
      if (parts.length < 2) return null;
      let next: Draft = d;
      for (const p of parts) next = take(next, { op: 'own', id: p.id }, on) ?? next;
      return { ...next, page: { ...next.page, parts: [], top: [...spaced(next.page.top).slice(0, -1), ...(page.top.some((l) => l.trim()) ? [''] : []), ...next.page.parts.map((p) => `- ${/\[\[[^\]]+\]\]/.exec(p.body.join('\n'))?.[0] ?? p.title}`), ''] } };
    }
  }
}

/** What remaking the page would do, before it is done. */
export function wouldBe(d: Draft, s: Extract<Step, { op: 'whole' | 'like' }>, today: string): Remade | null {
  if (s.op === 'like') return likeThat(d.page, readPage(s.text));
  const w = WHOLES.find((x) => x.id === s.to);
  return w ? remake(d.page, w, today) : null;
}

/** Every file this comes to when it is kept: the page, the notes made and added to, and what goes to the bin. */
export interface Job {
  path: string;
  /** A free page that becomes an ordinary one by this. */
  unfree: boolean;
  files: { path: string; was: string | null; text: string }[];
  /** Notes for the bin, each a part that was taken off. */
  bin: { title: string; text: string }[];
}
export function jobOf(d: Draft): Job {
  const own = draftText(d);
  const homes = homesOf(d, own);
  const text = follow(own, homes, d.path);
  // A free page is one still until something on it has moved.
  const flat = asLines(d.was);
  const was = flat === d.was ? d.was : writePage(readPage(flat));
  return {
    path: d.path,
    unfree: flat !== d.was && text !== was,
    files: [...(text !== was ? [{ path: d.path, was: d.was, text }] : []), ...Object.entries(d.others).filter(([, o]) => o.text !== o.was).map(([path, o]) => ({ path, ...o, text: follow(o.text, homes, path) }))],
    bin: d.binned.filter((p) => piecesOf(p.body).length).map((p) => ({ title: `${p.title}, from ${d.title}`, text: `# ${p.title}\n\n${ranked(p.body, 1 - p.level).join('\n').trim()}\n\nTaken off [[${d.title}]].\n` })),
  };
}
/** In a few words: "3 parts moved" is for the page to say; this says what else is touched. */
export function jobSays(j: Job, links = 0): string {
  const made = j.files.filter((f) => f.was === null).length;
  const more = j.files.filter((f) => f.was !== null && f.path !== j.path).length;
  const s = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
  return [made && `${s(made, 'note')} made`, more && `${s(more, 'other note')} added to`, links && `links in ${s(links, 'other note')} following`, j.bin.length && `${s(j.bin.length, 'part')} to the bin`].filter(Boolean).join(', ');
}
/** The other notes whose links pointed into what has moved, following it. */
export function linksOf(d: Draft, notes: readonly { path: string; text: string }[]): Job['files'] {
  const homes = homesOf(d, draftText(d));
  return notes.flatMap((n) => {
    if (n.path === d.path || d.others[n.path]) return [];
    const text = follow(n.text, homes, n.path);
    return text === n.text ? [] : [{ path: n.path, was: n.text, text }];
  });
}
