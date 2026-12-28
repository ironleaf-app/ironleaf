// Business setups in the window (src/shared/biz-setups.ts): thirteen ready-made Australian
// business starts written into a folder the person names. Files go through the same create as
// every note and view, nothing already there is ever overwritten (the plan skips it), progress
// is reported cleanly, and Undo moves every created file safely to the Bin.

import { bizSetupById, planBizSetup, splitBizSetupPath, type BizSetupOptions } from '../../../shared/biz-setups';
import * as A from './actions';
import { todayIso } from './starterTemplates';
import { loadFiles, loadNotes, showError, toast, getState } from './store';
import { openModal } from './modals';

export interface BizSetupResult {
  id: string;
  setupName: string;
  businessName: string;
  folder: string;
  made: string[];
  skipped: string[];
  open: string;
  boardPath?: string;
  calendarPath?: string;
  dashboardPath?: string;
  startHerePath?: string;
}

export interface StartBizSetupRunOptions {
  options?: BizSetupOptions;
  openImmediately?: boolean;
  onProgress?: (done: number, total: number, currentLabel: string) => void;
}

/** Opening the business setup studio (Home, the New menu, the palette and Settings all ask here). */
export function openBizSetup(setup?: string): void {
  openModal({ kind: 'biz-setup', ...(setup ? { setup } : {}) });
}

/** The paths already in the vault, so the plan leaves them alone. */
function existingPaths(): string[] {
  const s = getState();
  return [...s.notes.map((n) => n.path), ...s.files.map((f) => f.rel)];
}

function fileLabel(rel: string): string {
  const leaf = rel.split('/').pop() ?? rel;
  return leaf.replace(/\.(view\.json|canvas|md)$/i, '');
}

export async function startBizSetup(
  id: string,
  folderName: string,
  includeExamples = false,
  runOpts: StartBizSetupRunOptions = {},
): Promise<BizSetupResult | null> {
  const setup = bizSetupById(id);
  if (!setup) return null;
  const today = todayIso();
  const { options, openImmediately = true, onProgress } = runOpts;
  try {
    // Planned first against what is there, so a second run only fills the gaps.
    const first = planBizSetup(id, folderName, today, existingPaths(), includeExamples, options);
    const total = first.files.length;
    const made: string[] = [];
    for (let i = 0; i < total; i++) {
      const file = first.files[i];
      onProgress?.(i, total, fileLabel(file.path));
      const { folder: dir, base, ext } = splitBizSetupPath(file.path);
      made.push(await window.nv.files.create(dir, base, ext, file.text));
      onProgress?.(i + 1, total, fileLabel(file.path));
    }
    await Promise.all([loadNotes(), loadFiles()]);
    const allPaths = [...made, ...first.skipped];
    const findFirst = (pred: (p: string) => boolean) => {
      if (includeExamples) {
        const ex = allPaths.find((p) => p.includes('/Examples/') && pred(p));
        if (ex) return ex;
      }
      return allPaths.find(pred);
    };
    const boardPath = findFirst((p) => /board\.view\.json$/i.test(p)) ?? findFirst((p) => p.endsWith('.view.json'));
    const calendarPath = findFirst((p) => /calendar\.view\.json$/i.test(p));
    const dashboardPath = findFirst((p) => p.endsWith('.canvas'));
    const startHerePath = allPaths.find((p) => p.endsWith('/Start here.md')) ?? first.open;
    const open = planBizSetup(id, folderName, today, existingPaths(), includeExamples, options).open;
    const businessName = options?.businessName?.trim() || setup.name;

    if (openImmediately) {
      A.openPath(open, { where: 'tab' });
      toast(`Made ${businessName} in “${first.folder}”.`, { label: 'Undo', run: () => void undoBizSetup(made) });
    }
    return {
      id,
      setupName: setup.name,
      businessName,
      folder: first.folder,
      made,
      skipped: first.skipped,
      open,
      boardPath,
      calendarPath,
      dashboardPath,
      startHerePath,
    };
  } catch (err) {
    await Promise.all([loadNotes().catch(() => undefined), loadFiles().catch(() => undefined)]);
    if (openImmediately) showError(err);
    throw err;
  }
}

/** One press undoes a setup: what was made moves to the Bin, where it can be brought back. */
export async function undoBizSetup(made: string[]): Promise<boolean> {
  try {
    for (const path of made) await window.nv.files.trash(path);
    await Promise.all([loadNotes(), loadFiles()]);
    toast('Undone. The setup files are in Recently deleted.');
    return true;
  } catch (err) {
    showError(err);
    return false;
  }
}
