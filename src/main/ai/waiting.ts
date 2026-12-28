// An action the assistant would like to take, put into words for the person to say yes or no to: what it will do as a
// sentence, what it will do it with, and the notes it touches.

import { randomUUID } from 'node:crypto';
import { plural } from '../../shared/words';
import type { VaultIndex } from '../indexer';
import type { Waiting } from './keep';

export type WaitingDraft = Pick<Waiting, 'id' | 'asked' | 'action' | 'args' | 'words' | 'facts' | 'paths'>;

type Args = Record<string, unknown>;

const LISTS: Record<string, string> = { next: 'next steps', dates: 'key dates', risks: 'risks', decisions: 'decisions', people: 'people', documents: 'documents', updates: 'updates' };
/** Fields that say where or how, not what: left out of the lines shown. */
const QUIET = new Set(['project', 'path', 'mode', 'before', 'after', 'id', 'canvas', 'note']);

/** What their one line already says in full. */
const SAID = new Set(['move_note', 'move_to_bin', 'edit_note', 'remember', 'folder_delete', 'project_archive', 'tidy_apply']);

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
const fileTitle = (p: string) => (p.split('/').pop() ?? p).replace(/\.(?:md|canvas)$/i, '');
const folderOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
/** Long words from their start, then how much more there is: a yes is never given to more than it says. */
const short = (s: string, most = 900) => {
  if (s.length <= most) return s;
  const kept = s.slice(0, most).replace(/[\s,;:]+\S*$/, '');
  return `${kept}, and ${plural(s.slice(kept.length).split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length, 'more word')}`;
};
/** So many names, then how many more. */
const listed = (all: string[], most = 40) => (all.length > most ? `${all.slice(0, most).join(', ')} and ${all.length - most} more` : all.join(', '));

const label = (key: string): string => {
  const words = key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase();
  return words.charAt(0).toLocaleUpperCase('en-AU') + words.slice(1);
};

function value(v: unknown): string {
  if (v === null || v === '') return 'Nothing';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (Array.isArray(v)) return short(v.map(value).join(', '));
  if (typeof v === 'object') return short(Object.entries(v as Args).filter(([, x]) => x !== undefined && x !== '').map(([k, x]) => `${label(k).toLowerCase()} ${value(x)}`).join(', '));
  return short(String(v).replace(/\s+/g, ' ').trim());
}

/** The lines two versions of a note differ by, each once. */
function changed(before: string, after: string): { was: string; now: string } {
  const was = before.split('\n');
  const now = after.split('\n');
  const had = new Set(was);
  const has = new Set(now);
  return { was: short(was.filter((l) => l.trim() && !has.has(l)).join(' ')), now: short(now.filter((l) => l.trim() && !had.has(l)).join(' ')) };
}

export function waitingWords(o: { name: string; title: string; args: Args; asked: string; /** The line of the weekly tidy it is about. */ tidy?: { title: string; apply: string }; index: Pick<VaultIndex, 'get'>; noteAt(p: string): string | null }): WaitingDraft {
  const { name, args } = o;
  const titleOf = (p: string) => {
    const rel = o.noteAt(p);
    return (rel && o.index.get(rel)?.title) || fileTitle(p);
  };
  const at = (p: string) => o.noteAt(p) ?? p;
  const project = str(args.project);
  let words = '';
  let facts: Waiting['facts'] = [];
  let paths: string[] = [];
  switch (name) {
    case 'move_note': {
      const from = str(args.from);
      const to = str(args.to);
      const place = folderOf(to);
      words = place !== folderOf(at(from)) ? `Move ${titleOf(from)} to ${place || 'the top of your notes'}` : `Rename ${titleOf(from)} to ${fileTitle(to)}`;
      paths = [at(from)];
      break;
    }
    case 'move_to_bin': {
      const items = (Array.isArray(args.items) ? args.items : []).map(str).filter(Boolean);
      words = items.length === 1 ? `Move ${titleOf(items[0])} to Recently deleted` : `Move ${items.length} things to Recently deleted`;
      if (items.length > 1) facts = [{ label: 'What', value: listed(items.map(titleOf)) }];
      if (str(args.why)) facts.push({ label: 'Why', value: value(args.why) });
      paths = items.map(at);
      break;
    }
    case 'folder_delete':
      words = `Move the folder ${str(args.path)} to Recently deleted`;
      break;
    case 'remember':
      words = `Remember that ${str(args.fact).replace(/\.$/, '')}`;
      break;
    case 'edit_note': {
      const path = str(args.path);
      words = `Change the words of ${titleOf(path)}`;
      const d = changed(str(args.before), str(args.after));
      facts = [...(d.was ? [{ label: 'Was', value: d.was }] : []), ...(d.now ? [{ label: 'Now', value: d.now }] : [])];
      paths = [at(path)];
      break;
    }
    case 'tidy_apply': {
      const [first, ...rest] = (o.tidy?.apply ?? '').split(/(?<=\.)\s+/);
      const fix = first?.replace(/\.$/, '') ?? '';
      words = o.tidy?.title ? `${o.tidy.title}${fix ? `: ${fix.charAt(0).toLowerCase()}${fix.slice(1)}` : ''}` : 'Apply a tidy fix';
      facts = rest.length ? [{ label: 'Also', value: value(rest.join(' ')) }] : [];
      break;
    }
    case 'project_archive':
      words = `Put ${project} away with your finished projects`;
      break;
    case 'project_remove_item':
      words = `Take a line off ${project}’s ${LISTS[str(args.list)] ?? 'lists'}`;
      facts = [{ label: 'Line', value: str(args.number) }];
      break;
    case 'set_layout':
      words = `Lay ${project || 'the project'} out${str(args.layout) ? ` as a ${str(args.layout)}` : ' again'}`;
      facts = Object.entries((args.keys as Args) ?? {}).map(([k, v]) => ({ label: label(k), value: value(v) }));
      break;
    default: {
      const about = project || (str(args.note) && titleOf(str(args.note))) || (str(args.path) && titleOf(str(args.path)));
      words = `${o.title || label(name)}${about ? `: ${about}` : ''}`;
    }
  }
  if (!facts.length && !SAID.has(name)) facts = Object.entries(args).filter(([k, v]) => !QUIET.has(k) && v !== undefined).slice(0, 12).map(([k, v]) => ({ label: label(k), value: value(v) }));
  for (const key of ['note', 'path', 'project'] as const) {
    const rel = !paths.length && str(args[key]) ? o.noteAt(str(args[key])) : null;
    if (rel) paths = [rel];
  }
  return { id: randomUUID(), asked: short(o.asked, 400), action: name, args, words, facts, paths };
}
