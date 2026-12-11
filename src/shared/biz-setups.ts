// Business setups (src/shared/biz-setups.ts): thirteen ready-made starts for Australian small
// businesses, each adding folders, note templates with fields, saved views (boards, calendars,
// tables), a live dashboard, repeating checklists and a Start here home note.
// The plan is pure: given the files already in the vault, the list of files to write. Nothing
// existing is ever overwritten: files already there are skipped, and Undo moves what was made
// to the Bin. Made-up example records are off by default: they arrive only when asked, inside
// one Examples folder.

import { cleanStarterFolder, longDay } from './starter-templates';
import { accountingSetup } from './setups/accounting';
import { bookkeeperSetup } from './setups/bookkeeper';
import { agencySetup } from './setups/agency';
import { tradesSetup } from './setups/trades';
import { builderSetup } from './setups/builder';
import { consultingSetup } from './setups/consulting';
import { propertySetup } from './setups/property';
import { realestateSetup } from './setups/realestate';
import { clinicSetup } from './setups/clinic';
import { hospitalitySetup } from './setups/hospitality';
import { nonprofitSetup } from './setups/nonprofit';
import { shopSetup } from './setups/shop';
import { generalSetup } from './setups/general';

export type BizSetupCategory =
  | 'Finance'
  | 'Trades and property'
  | 'Client services'
  | 'Hospitality and retail'
  | 'Operations';

export const BIZ_SETUP_CATEGORIES: BizSetupCategory[] = [
  'Finance',
  'Trades and property',
  'Client services',
  'Hospitality and retail',
  'Operations',
];

export type BizTeamSize = 'solo' | 'small' | 'growing';

export interface BizSetupParts {
  boards?: boolean;
  templates?: boolean;
  checklists?: boolean;
  dashboard?: boolean;
}

export interface BizSetupOptions {
  businessName?: string;
  teamSize?: BizTeamSize;
  parts?: BizSetupParts;
}

export interface BizSetupFile {
  /** The file's path in the vault, folder first ("Accounts/Jobs/June BAS.md"). */
  path: string;
  text: string;
}

export interface BizSetup {
  id: string;
  name: string;
  category: BizSetupCategory;
  /** One plain line: what it sets up. */
  words: string;
  /** Short crisp capability chips shown on the setup card. */
  highlights: string[];
  /** The folder name offered (the person can change it). */
  folder: string;
  /** Which made file opens after (a view, a project page, a note). */
  open: string;
  /** Every file, with example records dated around `today` (YYYY-MM-DD). Made-up example
   *  records arrive only when `withExamples` is set, inside one Examples folder. */
  files(folder: string, today: string, withExamples?: boolean, options?: BizSetupOptions): BizSetupFile[];
}

export const BIZ_SETUPS: BizSetup[] = [
  accountingSetup,
  bookkeeperSetup,
  agencySetup,
  tradesSetup,
  builderSetup,
  consultingSetup,
  propertySetup,
  realestateSetup,
  clinicSetup,
  hospitalitySetup,
  nonprofitSetup,
  shopSetup,
  generalSetup,
];

export const BIZ_SETUP_IDS = BIZ_SETUPS.map((s) => s.id);

export const bizSetupById = (id: string): BizSetup | undefined => BIZ_SETUPS.find((s) => s.id === id);

export interface BizSetupPlan {
  /** The folder, tidied (blank falls back to the setup's own). */
  folder: string;
  /** The files to write (nothing in this list already exists). */
  files: BizSetupFile[];
  /** Files the setup holds that are already there, left alone. */
  skipped: string[];
  /** Which file opens after (the full path in the vault): the setup's file where it was made, so an
   *  example that moved under Examples still opens, and Start here when its file is not made. */
  open: string;
}

/** A vault path tidied for comparing (backslashes read as folders, ends trimmed). */
function tidyPath(path: string): string {
  return path.replace(/\\/g, '/').trim();
}

function isTemplateFile(at: string, path: string): boolean {
  return path.startsWith(`${at}/Templates/`);
}

function isBoardOrViewFile(path: string): boolean {
  return path.endsWith('.view.json');
}

function isDashboardFile(path: string): boolean {
  return path.endsWith('.canvas');
}

function isChecklistFile(at: string, file: BizSetupFile): boolean {
  if (!file.path.endsWith('.md')) return false;
  if (file.path === `${at}/Start here.md` || file.path.startsWith(`${at}/Templates/`) || file.path.startsWith(`${at}/Examples/`)) return false;
  return /checklist/i.test(file.path);
}

function keepByParts(at: string, file: BizSetupFile, parts?: BizSetupParts): boolean {
  if (!parts) return true;
  if (parts.boards === false && isBoardOrViewFile(file.path)) return false;
  if (parts.templates === false && isTemplateFile(at, file.path)) return false;
  if (parts.checklists === false && isChecklistFile(at, file)) return false;
  if (parts.dashboard === false && isDashboardFile(file.path)) return false;
  return true;
}

/** The plan for a setup: its files split into writes and already-there skips, dated around `today`.
 *  The manifest lists both, so the person sees what arrived and what was left alone. */
export function planBizSetup(
  id: string,
  folder: string,
  today: string,
  existing: readonly string[],
  withExamples = false,
  options?: BizSetupOptions,
): BizSetupPlan {
  const setup = bizSetupById(id);
  if (!setup) throw new Error(`There is no business setup called "${id}".`);
  const at = cleanStarterFolder(folder, setup.folder);
  const have = new Set(existing.map(tidyPath));
  // The kit itself is the same with examples or without: its lists, boards and dashboard show the person's own folders.
  // The examples come whole under Examples, with views of their own, so deleting that folder leaves the kit as it was.
  const ex = `${at}/Examples/`;
  const kit = setup.files(at, today, false, options).filter((f) => !f.path.startsWith(ex));
  const shown = withExamples ? setup.files(at, today, true, options) : [];
  const rawFiles = [
    ...kit.map((f) => (f.path === `${at}/Start here.md` ? shown.find((x) => x.path === f.path) ?? f : f)),
    ...shown.filter((f) => f.path.startsWith(ex)),
    ...shown
      .filter((f) => f.path.startsWith(`${at}/Views/`))
      .map((f) => ({ ...f, path: `${ex}${f.path.slice(at.length + 1)}` })),
  ];
  const files = rawFiles.filter((f) => keepByParts(at, f, options?.parts));
  const writes = files.filter((f) => !have.has(tidyPath(f.path)));
  const skipped = files.filter((f) => have.has(tidyPath(f.path))).map((f) => f.path);
  const hasExamples = writes.some((f) => f.path.startsWith(ex)) || skipped.some((p) => p.startsWith(ex));
  const bizTitle = options?.businessName?.trim() || setup.name;
  const manifest: BizSetupFile = {
    path: `${at}/Setup manifest.md`,
    text: `---\nstarter: setup-${id}\n---\n# Setup manifest: ${bizTitle}\n\nThese notes are from the “Set up for ${setup.name.toLowerCase()}” choice, made ${longDay(today)}.${hasExamples ? ' Files under Examples are made up, to show how it works: change them into your own, or delete the Examples folder.' : ' Change them into your own, or delete the “' + at + '” folder to remove them all.'}\n\nAdded now:\n\n${writes.map((f) => `- ${f.path}`).join('\n') || '- Nothing: it was all there already.'}\n${skipped.length ? `\nAlready there, left alone:\n\n${skipped.map((p) => `- ${p}`).join('\n')}\n` : ''}`,
  };
  const manifestExists = have.has(tidyPath(manifest.path));
  const made = new Set([...writes.map((f) => f.path), ...skipped]);
  const open =
    [...(withExamples ? [`${at}/Examples/${setup.open}`] : []), `${at}/${setup.open}`, `${at}/Start here.md`].find((p) => made.has(p)) ??
    `${at}/Start here.md`;
  return {
    folder: at,
    files: manifestExists ? writes : [...writes, manifest],
    skipped: manifestExists ? [...skipped, manifest.path] : skipped,
    open,
  };
}

/** A setup file split for window.nv.files.create (folder, base name, extension). */
export function splitBizSetupPath(path: string): { folder: string; base: string; ext: '.md' | '.view.json' | '.canvas' } {
  const lower = path.toLowerCase();
  const ext: '.md' | '.view.json' | '.canvas' = lower.endsWith('.view.json')
    ? '.view.json'
    : lower.endsWith('.canvas')
      ? '.canvas'
      : '.md';
  const without = path.slice(0, -ext.length);
  const slash = without.lastIndexOf('/');
  return slash < 0 ? { folder: '', base: without, ext } : { folder: without.slice(0, slash), base: without.slice(slash + 1), ext };
}
