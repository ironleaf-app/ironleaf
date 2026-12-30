// The ways notes come in from somewhere else. Three engines read them (another app's export made into notes, an app paired
// with where its notes came from, and a folder or another vault merged in); here each says the same few things.

import type { MigratorKind } from '../../../../../shared/migrate-apps';
import { SOURCE_APPS, SOURCE_HOW, planWords, summaryWords, type FileKind, type PairProgress } from '../../../../../shared/pairing/types';
import { sizeWords } from '../../../../../shared/vault-place';
import { joinNames } from '../../../../../shared/words';
import { docs } from '../../../state/docs';
import type { LastImport } from '../../../state/imports';

/** What came in, for the Import page to say and undo later: the notes themselves, or how many and who keeps the list. */
export type Made = Pick<LastImport, 'paths' | 'where' | 'notes' | 'keeper'> & { from?: string };
export interface Came {
  words: string;
  made?: Made;
  first?: string;
  lists: { name: string; of: { what: string; why?: string }[] }[];
  /** Notes changed both here and there: yours is kept, theirs beside it. */
  both?: { yours: string; theirs: string }[];
  undo?(): Promise<string>;
}
export interface Found {
  title: string;
  say: string;
  sample: readonly string[];
  more: number;
  /** What won't come in, or won't come in as it is, with why. */
  lists?: Came['lists'];
  warn?: string;
  /** Where they go, when that can be chosen; `again` looks once more with another folder. */
  into?: string;
  again?(into: string): Promise<Found>;
  go(say: (words: string, part: number) => void): Promise<Came>;
  stop?(): void;
}
export interface Way {
  name: string;
  what: string;
  how: string;
  picks: { label: string; find(): Promise<Found | null> }[];
}

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-AU')} ${n === 1 ? one : many}`;
const some = (parts: [number, string, string?][]) => parts.filter(([n]) => n > 0).map(([n, one, many]) => count(n, one, many));

const MOVED: Record<MigratorKind, string> = { notion: 'Notion', 'markdown-vault': 'your folder' };

function moved(kind: MigratorKind, mode: 'file' | 'folder') {
  const look = async (sourcePath: string, targetFolder?: string): Promise<Found> => {
    const r = await window.nv.migrateApps.preview({ kind, sourcePath, targetFolder });
    const along = some([[r.databaseCount, 'table'], [r.sectionCount, 'section'], [r.attachmentCount, 'picture or file', 'pictures and files']]);
    return {
      title: `${count(r.noteCount, 'note')} from “${r.sourceName}”`,
      say: [along.length ? `${joinNames(along)} come with them.` : '', r.rewrittenLinks ? `${count(r.rewrittenLinks, 'link')} between them will keep working.` : '', r.duplicateSkipped ? `${count(r.duplicateSkipped, 'file')} already here, word for word, will be left.` : ''].filter(Boolean).join(' '),
      sample: r.samplePaths,
      more: Math.max(0, r.noteCount - r.samplePaths.length),
      warn: r.warnings.join(' '),
      into: r.targetFolder,
      again: (into) => look(sourcePath, into),
      go: async () => {
        const done = await window.nv.migrateApps.run({ kind, sourcePath, targetFolder: r.targetFolder });
        const [notes, files] = [done.importedPaths.length, done.createdAttachments.length];
        // Nothing new leaves the last import on record, and its Undo with it.
        if (!notes && !files) return { words: 'All of it is here already, so nothing was added.', lists: [] };
        return {
          words: `${notes ? count(notes, 'note') : count(files, 'file')} from ${MOVED[kind]} ${(notes || files) === 1 ? 'is' : 'are'} in ${done.targetFolder} now.`,
          made: { paths: [...done.createdAttachments, ...done.importedPaths], notes, where: done.targetFolder },
          first: done.importedPaths[0],
          lists: [],
        };
      },
    };
  };
  return async () => {
    const at = await window.nv.migrateApps.pickSource(kind, mode);
    return at ? look(at) : null;
  };
}

const PHASE: Record<PairProgress['phase'], string> = { indexing: 'Looking at your notes', notes: 'Bringing notes in', files: 'Bringing pictures and files in', views: 'Making tables' };

const paired = (kind: FileKind, mode?: 'file' | 'folder') => async (): Promise<Found | null> => {
  const plan = await window.nv.pairing.pick(kind, mode);
  if (!plan) return null;
  const total = plan.notes + plan.daily;
  return {
    title: `${count(total, 'note')} from ${plan.app}`,
    // What is left out has its own list, so the words stop before it.
    say: planWords({ ...plan, skipped: [] }),
    lists: [{ name: 'Left out', of: plan.skipped }],
    sample: plan.sample,
    more: Math.max(0, total - plan.sample.length),
    stop: () => void window.nv.pairing.cancel(),
    go: async (say) => {
      const off = window.nv.pairing.onProgress((p) => say(PHASE[p.phase], p.total ? p.done / p.total : 0));
      try {
        const s = await window.nv.pairing.bring();
        return {
          words: summaryWords({ ...s, skipped: [] }),
          first: s.written[0],
          both: s.conflicts.map((c) => ({ yours: c.rel, theirs: c.copy })),
          lists: [{ name: 'Left out', of: s.skipped }],
          made: s.undoable?.notes ? { paths: [], where: s.into, notes: s.undoable.notes, keeper: { pair: s.pairId } } : undefined,
          undo: s.undoable?.notes ? async () => (await window.nv.pairing.undoPair(s.pairId)).words : undefined,
        };
      } finally {
        off();
      }
    },
  };
};

const changed = () => ['nv-place-changed', 'nv-home-changed'].forEach((e) => window.dispatchEvent(new Event(e)));

const merged = (kind: 'folder' | 'zip') => async (): Promise<Found | null> => {
  const plan = await window.nv.home.pickImport(kind);
  if (!plan) return null;
  return {
    title: `${count(plan.notes, 'note')} from “${plan.sourceName}”`,
    say: `${count(plan.files, 'file')} in all, ${sizeWords(plan.bytes)}. ${plan.kind === 'vault' ? 'They keep their folders. What is the same comes in once, and notes that differ are combined with every line kept.' : `They go in a folder called “${plan.into}”. Pages from other apps become notes, with the originals kept beside them.`}`,
    sample: plan.sample,
    more: Math.max(0, plan.notes - plan.sample.length),
    stop: () => void window.nv.home.cancelImport(),
    go: async (say) => {
      const off = window.nv.home.onProgress((p) => say('Bringing them in', p.total ? p.done / p.total : 0));
      try {
        await docs.flush();
        const s = await window.nv.home.importNow();
        changed();
        const id = s.undoable && s.undoable.notes + s.undoable.files > 0 ? s.batchId : undefined;
        return {
          words: s.words,
          lists: [
            { name: 'To look over', of: (s.review ?? []).map((r) => ({ what: r.rel, why: r.why })) },
            { name: 'Combined with yours', of: s.merged.map((what) => ({ what })) },
            { name: 'Kept beside yours', of: s.keptApart.map((k) => ({ what: k.at })) },
            { name: 'Left out', of: s.skipped.map((k) => ({ what: k.rel, why: k.why })) },
          ],
          made: id && s.undoable?.notes ? { paths: [], where: s.into, notes: s.undoable.notes, keeper: { home: id }, from: `“${plan.sourceName}”` } : undefined,
          undo: id ? async () => (await window.nv.home.undoImport(id).finally(changed)).words : undefined,
        };
      } finally {
        off();
      }
    },
  };
};

const pair = (kind: FileKind): Way => ({
  name: SOURCE_APPS[kind],
  what: SOURCE_HOW[kind].what,
  how: `${SOURCE_HOW[kind].how} Bring a newer one in later and what you changed here is kept.`,
  picks: [
    ...(SOURCE_HOW[kind].pick === 'either' || kind === 'evernote' || kind === 'readwise' ? [{ label: 'A folder of them', find: paired(kind, 'folder') }] : []),
    { label: SOURCE_HOW[kind].pick === 'folder' ? 'Choose the folder' : 'Choose the file', find: paired(kind) },
  ],
});

export const WAYS = {
  notion: { name: 'Notion', what: 'An export of a page or of everything', how: 'In Notion, open Settings and choose Export all workspace content, or Export from a page’s own menu. Ask for Markdown and CSV, with subpages.', picks: [{ label: 'An unzipped folder', find: moved('notion', 'folder') }, { label: 'Choose the .zip', find: moved('notion', 'file') }] },
  onenote: pair('onenote'),
  vault: { name: 'Markdown notes', what: 'A folder of notes, links and pictures and all', how: 'The folder is copied. Links, tags, pictures and folders come across as they are, and nothing in the old place changes.', picks: [{ label: 'Choose the folder', find: moved('markdown-vault', 'folder') }] },
  apple: { name: 'Apple Notes', what: 'A folder of exported notes', how: 'Save your notes out of Apple Notes as web pages or PDFs into one folder, then choose that folder.', picks: [{ label: 'Choose the folder', find: merged('folder') }] },
  evernote: pair('evernote'),
  keep: pair('keep'),
  logseq: pair('logseq'),
  roam: pair('roam'),
  readwise: pair('readwise'),
  again: { ...pair('notion'), name: 'Notion, kept in step' },
  folder: { name: 'A folder of pages', what: 'Notes, Word files, web pages or spreadsheets', how: 'Word files, web pages and spreadsheets are made into notes, with the originals kept beside them.', picks: [{ label: 'Choose the folder', find: merged('folder') }] },
  elsewhere: { name: 'Your notes from another PC', what: 'A copy exported there, or the folder on a USB drive', how: 'What is the same comes in once. Notes that differ are combined with every line kept, and nothing here is renamed or lost.', picks: [{ label: 'The folder itself', find: merged('folder') }, { label: 'Choose the .zip', find: merged('zip') }] },
} satisfies Record<string, Way>;
