// The first five minutes (3.1, 9 Dec 2026): the pieces a new person meets before they decide Ironleaf beats what they
// use now. The apps notes come from, shown as the person knows them (a Markdown vault, Notion, Evernote, Logseq…), each going
// to the import that already handles it (views/ImportView.tsx); the demo workspace's door and its banner on Today; and
// the guide's small memory (which steps were tried, whether it was hidden), kept per vault in this window's storage.

import { useCallback, useEffect, useState } from 'react';
import type { FileKind } from '../../../shared/pairing/types';
import { Icon, type IconName } from './Icon';
import { openMenu } from './Menu';
import * as A from '../state/actions';
import { showError, useApp } from '../state/store';

/** Where a person's notes are now, by the app they use. `folder` merges a folder in; `open` reads one where it is. */
export type ImportAppId = 'vault' | FileKind | 'apple' | 'onenote';
export interface ImportApp {
  id: ImportAppId;
  name: string;
  /** Two letters on the tile: the app by its initials, never its logo. */
  mark: string;
  what: string;
}

export const IMPORT_APPS: ImportApp[] = [
  { id: 'vault', name: 'Markdown vault', mark: 'Md', what: 'A notes folder, links and all' },
  { id: 'notion', name: 'Notion', mark: 'No', what: 'A workspace export (.zip)' },
  { id: 'evernote', name: 'Evernote', mark: 'Ev', what: 'Notebook exports (.enex)' },
  { id: 'logseq', name: 'Logseq', mark: 'Lq', what: 'Your graph folder' },
  { id: 'apple', name: 'Apple Notes', mark: 'An', what: 'An exported folder' },
  { id: 'onenote', name: 'OneNote', mark: 'On', what: 'Exported pages' },
  { id: 'keep', name: 'Google Keep', mark: 'Gk', what: 'A Takeout export' },
  { id: 'roam', name: 'Roam', mark: 'Ro', what: 'A graph export (.json)' },
  { id: 'readwise', name: 'Readwise', mark: 'Rw', what: 'Highlights (.csv)' },
];

const FILE_KINDS: readonly string[] = ['evernote', 'notion', 'keep', 'readwise', 'logseq', 'roam'];
export const isFileKind = (id: ImportAppId): id is FileKind => FILE_KINDS.includes(id);

/** What the Import page opens with when another screen sent the person there for one app (read once). */
let importHint: ImportAppId | null = null;
export function setImportHint(id: ImportAppId | null): void {
  importHint = id;
}
export function takeImportHint(): ImportAppId | null {
  const hint = importHint;
  importHint = null;
  return hint;
}

/** From inside a vault: to the Import page, already on this app's way in. */
export function bringFrom(id: ImportAppId): void {
  setImportHint(id);
  A.openImport();
}

/** The apps as tiles: initials, name, what to bring. `compact` draws the name only (the guide's card). */
export function ImportApps({ onPick, compact, apps = IMPORT_APPS }: { onPick(app: ImportApp, at: HTMLElement): void; compact?: boolean; apps?: ImportApp[] }) {
  return (
    <div className={`fr-apps${compact ? ' is-compact' : ''}`} role="list" aria-label="Apps to bring notes from">
      {apps.map((app) => (
        <button key={app.id} type="button" role="listitem" className="fr-app" data-app={app.id} title={compact ? `${app.name}: ${app.what}` : undefined} onClick={(e) => onPick(app, e.currentTarget)}>
          <span className="fr-app-mark" aria-hidden="true">{app.mark}</span>
          <span className="fr-app-words">
            <span className="fr-app-name">{app.name}</span>
            {!compact && <span className="fr-app-what">{app.what}</span>}
          </span>
        </button>
      ))}
    </div>
  );
}

/** A Markdown vault's two honest ways: copied in (merged here), or read where it is (its other app keeps working on it too). */
export function vaultMenu(at: HTMLElement, copyIn: () => void): void {
  openMenu(at, [
    { label: 'Copy it into this vault', icon: 'download', run: copyIn },
    { label: 'Open it where it is (your other app keeps working too)', icon: 'folderOpen', run: () => void window.nv.vault.pick().catch(showError) },
  ]);
}

/** Open the demo workspace (made fresh in Ironleaf's own data; the person's vault is never touched). */
export function openDemo(): Promise<void> {
  return window.nv.vault.demo().then(
    () => undefined,
    (err: unknown) => showError(err),
  );
}

/** The demo's own line on Today: what this is, and the way back to the person's own vault. */
export function DemoBanner() {
  const demo = useApp((s) => !!s.vault?.demo);
  if (!demo) return null;
  return (
    <section className="fr-demo-banner" data-section="demo" aria-label="The demo workspace">
      <span className="fr-demo-icon" aria-hidden="true">
        <Icon name="sparkle" size={16} />
      </span>
      <span className="fr-demo-words">
        <strong>You are exploring the demo.</strong> Fernhill Studio is made up: change anything, nothing here touches your own notes.
      </span>
      <span className="fr-demo-actions">
        <button type="button" className="button" onClick={() => A.openPath('Start here.md')}>
          What to try
        </button>
        <button type="button" className="button primary" onClick={() => void window.nv.vault.library().catch(showError)}>
          Leave the demo
        </button>
      </span>
    </section>
  );
}

/** What the demo holds, as the chips a person will find on Today (so the card says what a click shows). */
export function DemoInside() {
  return (
    <ul className="fr-demo-inside" aria-label="In the demo">
      <li className="is-late"><strong>1</strong> late</li>
      <li className="is-due"><strong>2</strong> due today</li>
      <li className="is-meet"><strong>2</strong> meetings today</li>
      <li className="is-risk"><strong>1</strong> project at risk</li>
      <li className="is-wait"><strong>4</strong> to chase</li>
    </ul>
  );
}

/** One path into Ironleaf on the guide and the welcome screen: an icon, a title, a line, and its way in. */
export function PathCard({ tone, icon, step, title, words, children }: { tone: 'demo' | 'bring' | 'start'; icon: IconName; step?: string; title: string; words: string; children: React.ReactNode }) {
  return (
    <div className={`fr-path is-${tone}`}>
      <div className="fr-path-head">
        <span className="fr-path-icon" aria-hidden="true">
          <Icon name={icon} size={18} />
        </span>
        {step && <span className="fr-path-step">{step}</span>}
      </div>
      <h3 className="fr-path-title">{title}</h3>
      <p className="fr-path-words">{words}</p>
      <div className="fr-path-do">{children}</div>
    </div>
  );
}

type GuideMemory = { hidden?: boolean; tried?: Record<string, boolean> };
const memoryKey = (vaultPath: string | undefined) => `ironleaf.first-run.${vaultPath ?? ''}`;
function readMemory(vaultPath: string | undefined): GuideMemory {
  try {
    const raw = window.localStorage.getItem(memoryKey(vaultPath));
    return raw ? (JSON.parse(raw) as GuideMemory) : {};
  } catch {
    return {};
  }
}

/** The guide's memory for the open vault: which steps were tried, and whether the person hid it. */
export function useGuideMemory(): { memory: GuideMemory; tried(step: string): void; hide(): void } {
  const vaultPath = useApp((s) => s.vault?.path);
  const [memory, setMemory] = useState<GuideMemory>(() => readMemory(vaultPath));
  useEffect(() => setMemory(readMemory(vaultPath)), [vaultPath]);
  const save = useCallback(
    (next: GuideMemory) => {
      setMemory(next);
      try {
        window.localStorage.setItem(memoryKey(vaultPath), JSON.stringify(next));
      } catch {
        // Storage refused (a private window): the guide still works for this visit.
      }
    },
    [vaultPath],
  );
  return {
    memory,
    tried: (step) => save({ ...memory, tried: { ...memory.tried, [step]: true } }),
    hide: () => save({ ...memory, hidden: true }),
  };
}
