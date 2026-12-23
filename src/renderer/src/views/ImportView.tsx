// Import (8.7 w4a, 30 Oct 2026): bring outside stuff in — a spreadsheet (each row a note), Markdown files, a folder
// of notes (read where it is, or copied in), a vault export, or notes from another app. You see where each bit goes
// first; the last import can be undone (its notes go to Recently deleted). The real paths: state/importCsv.ts for
// spreadsheets, state/imports.ts for Markdown files, components/VaultHome.tsx's ImportDialog for folders, vault
// exports and pairing.

import { useEffect, useRef, useState } from 'react';
import type { MigrateDryRunReport, MigrateImportResult, MigratorKind } from '../../../shared/migrate-apps';
import type { FileKind as SourceKind } from '../../../shared/pairing/types';
import { Icon, type IconName } from '../components/Icon';
import { openMenu } from '../components/Menu';
import { ImportDialog } from '../components/VaultHome';
import { PairDialog } from '../components/PairedSources';
import { ImportApps, isFileKind, vaultMenu, takeImportHint, type ImportApp } from '../components/FirstRun';
import type * as W from '../state/workspace';
import { showError, toast, useApp } from '../state/store';
import { Crumbs, ViewHeader } from './ViewHeader';
import { importMarkdownFiles, loadLastImport, saveLastImport, undoLastImport, type LastImport } from '../state/imports';
import { importCsv } from '../state/importCsv';
import { landFiles, pasteEmail, pdfFromProjectFolder, saveFromMail } from '../state/intake';

const when = (at: number) => {
  const m = Math.round((Date.now() - at) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return new Date(at).toLocaleString('en-AU', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
};
const readText = (f: File): Promise<string> => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result ?? ''));
  r.onerror = () => reject(new Error(`Couldn’t read ${f.name}.`));
  r.readAsText(f);
});

interface MigrateAppsBridge {
  pickSource(kind: MigratorKind, mode: 'file' | 'folder'): Promise<string | null>;
  preview(req: { kind: MigratorKind; sourcePath: string; targetFolder?: string }): Promise<MigrateDryRunReport>;
  run(req: { kind: MigratorKind; sourcePath: string; targetFolder?: string }): Promise<MigrateImportResult>;
}

function migrateAppsBridge(): MigrateAppsBridge | undefined {
  return (window.nv as unknown as { migrateApps?: MigrateAppsBridge } | undefined)?.migrateApps;
}

const MIGRATOR_CARDS: {
  kind: MigratorKind;
  title: string;
  format: string;
  icon: IconName;
  description: string;
  features: string[];
  fileLabel?: string;
  folderLabel: string;
}[] = [
  {
    kind: 'notion',
    title: 'Import from Notion',
    format: '.zip export or extracted folder',
    icon: 'layers',
    description: 'Opens nested Notion exports directly, cleans filenames, converts CSV databases into Markdown tables with frontmatter, and rewrites internal links and images.',
    features: [
      'Strips Notion suffix codes from notes and folders',
      'Converts CSV databases with row subpage links',
      'Skips identical files on repeat imports',
    ],
    fileLabel: 'Choose .zip export',
    folderLabel: 'Choose folder',
  },
  {
    kind: 'onenote',
    title: 'Import from OneNote',
    format: '.mht, .html, or notebook folder',
    icon: 'book',
    description: 'Decodes OneNote archives and embedded images into Attachments, converts checklists and tables, and maps sections into coloured Binder tabs.',
    features: [
      'Extracts embedded images cleanly into Attachments',
      'Preserves headings, checklists, callouts, and tables',
      'Creates coloured Binder section tabs automatically',
    ],
    fileLabel: 'Choose .mht or .html',
    folderLabel: 'Choose folder',
  },
  {
    kind: 'markdown-vault',
    title: 'Import Markdown vault',
    format: '.md notes and wikilinks',
    icon: 'folder',
    description: 'Copies a folder of Markdown notes, wikilinks, tags, and attachments into this vault with a full dry-run preview before writing.',
    features: [
      'Keeps folder hierarchy, wikilinks, and attachments',
      'Dry-run count preview before importing',
      'Deduplicates unchanged files automatically',
    ],
    folderLabel: 'Choose vault folder',
  },
];

const MIGRATOR_LABELS: Record<MigratorKind, string> = {
  notion: 'Notion export',
  onenote: 'OneNote notebook',
  'markdown-vault': 'Markdown vault',
};

export function ImportView({ tab }: { tab: W.TabState }) {
  const vault = useApp((s) => s.vault);
  const canEdit = useApp((s) => s.canEdit);
  const [last, setLast] = useState<LastImport | null>(null);
  // Which import door the dialog opens on (10.0 item 16): the Folder row opens on folder, the other-app row on apps.
  const [dialog, setDialog] = useState<null | 'folder' | 'apps' | 'all'>(null);
  const [pair, setPair] = useState<SourceKind | null>(null);
  const [over, setOver] = useState(false);
  const [migratingKind, setMigratingKind] = useState<MigratorKind | null>(null);
  const [preview, setPreview] = useState<MigrateDryRunReport | null>(null);
  const [targetFolder, setTargetFolder] = useState('');
  const [previewBusy, setPreviewBusy] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [importResult, setImportResult] = useState<MigrateImportResult | null>(null);
  const mdPick = useRef<HTMLInputElement>(null);
  const mailPick = useRef<HTMLInputElement>(null);
  const pdfPick = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setLast(loadLastImport(vault?.path));
  }, [vault?.path]);
  // 3.1 (9 Dec 2026, the first five minutes): one tile per app the person knows, each to the way in that handles it.
  const fromApp = (app: ImportApp, at?: HTMLElement) => {
    if (!canEdit) return;
    if (isFileKind(app.id)) setPair(app.id);
    else if (app.id === 'vault' && at) vaultMenu(at, () => setDialog('folder'));
    else setDialog('folder');
  };
  // Sent here for one app (Today's guide, the welcome screen): its way in opens at once.
  useEffect(() => {
    const hint = takeImportHint();
    if (!hint) return;
    if (isFileKind(hint)) setPair(hint);
    else setDialog('folder');
  }, []);
  const done = (made: string[], where: string, source: string) => {
    const v: LastImport = { source, where, paths: made, at: Date.now() };
    saveLastImport(vault?.path, v);
    setLast(v);
  };
  const startMigrator = async (kind: MigratorKind, mode: 'file' | 'folder') => {
    if (!canEdit) return;
    const api = migrateAppsBridge();
    if (!api) {
      if (kind === 'notion') setPair('notion');
      else setDialog('folder');
      return;
    }
    setMigratingKind(kind);
    setPreviewBusy(true);
    setImportResult(null);
    try {
      const picked = await api.pickSource(kind, mode);
      if (!picked) {
        setPreviewBusy(false);
        return;
      }
      const report = await api.preview({ kind, sourcePath: picked });
      setPreview(report);
      setTargetFolder(report.targetFolder);
    } catch (err) {
      showError(err);
    } finally {
      setPreviewBusy(false);
    }
  };
  const refreshMigrationPreview = async () => {
    const api = migrateAppsBridge();
    if (!api || !preview) return;
    setPreviewBusy(true);
    try {
      const report = await api.preview({
        kind: preview.kind,
        sourcePath: preview.sourcePath,
        targetFolder: targetFolder.trim() || undefined,
      });
      setPreview(report);
      setTargetFolder(report.targetFolder);
    } catch (err) {
      showError(err);
    } finally {
      setPreviewBusy(false);
    }
  };
  const executeMigration = async () => {
    const api = migrateAppsBridge();
    if (!api || !preview || !canEdit) return;
    setImportBusy(true);
    try {
      const res = await api.run({
        kind: preview.kind,
        sourcePath: preview.sourcePath,
        targetFolder: targetFolder.trim() || undefined,
      });
      setImportResult(res);
      setPreview(null);
      done(res.importedPaths, res.targetFolder, MIGRATOR_LABELS[res.kind]);
      toast(`Imported ${res.importedPaths.length === 1 ? '1 note' : `${res.importedPaths.length} notes`} into ${res.targetFolder}.`);
    } catch (err) {
      showError(err);
    } finally {
      setImportBusy(false);
    }
  };
  const csv = (picked?: { name: string; text: string }) => void importCsv({ picked, onDone: done }).catch(showError);
  const md = async (files: File[]) => {
    const texts = await Promise.all(files.map(async (f) => ({ name: f.name, text: await readText(f) }))).catch((err: unknown) => (showError(err), null));
    if (texts) void importMarkdownFiles(texts, done);
  };
  const choose = (e: React.MouseEvent<HTMLElement>) =>
    openMenu(e.currentTarget, [
      { label: 'An email (.eml, .msg)', icon: 'mail', run: () => mailPick.current?.click() },
      { label: 'A PDF', icon: 'file', run: () => pdfPick.current?.click() },
      { label: 'A spreadsheet (CSV)', icon: 'table', run: () => csv() },
      { label: 'Notes as text files (Markdown)', icon: 'file', run: () => mdPick.current?.click() },
      { label: 'A folder, a notes export, or another app', icon: 'folder', run: () => setDialog('all') },
    ]);
  const drop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setOver(false);
    if (!canEdit) return;
    const files = [...(e.dataTransfer?.files ?? [])];
    const csvs = files.filter((f) => /\.csv$/i.test(f.name));
    const mds = files.filter((f) => /\.(md|markdown|mdown|mkd)$/i.test(f.name));
    const arrivals = files.filter((f) => /\.(eml|msg|pdf)$/i.test(f.name));
    if (!csvs.length && !mds.length && !arrivals.length) {
      toast('Drop an email, a PDF, .csv or .md files here. A folder comes in with Choose from this PC.');
      return;
    }
    // Each spreadsheet in turn (F7): one at a time, each with its own folder and table.
    for (const c of csvs) {
      try {
        await importCsv({ picked: { name: c.name, text: await readText(c) }, onDone: done });
      } catch (err) {
        showError(err);
      }
    }
    if (mds.length) void md(mds);
    if (arrivals.length) void landFiles(arrivals);
  };
  return (
    <>
      {/* Import opens from More, not from Settings (3.2): the crumb names the place alone. */}
      <ViewHeader tab={tab} crumb={<Crumbs trail={[]} here={<b>Import</b>} />} />
      <div className="nv-page-scroll">
        <div className="nv-page im-page">
          <h1 className="w4a-title">Import</h1>
        <p className="vsub">Bring outside stuff in. You see where each bit goes first, and you can undo it.</p>
        <section className="mg-section" aria-labelledby="mg-heading">
          <div className="mg-banner">
            <span className="mg-banner-eyebrow">One-click workspace migrators</span>
            <h2 id="mg-heading" className="mg-banner-title">Switch from Notion, OneNote, or a Markdown vault with zero loss</h2>
            <p className="mg-banner-sub">
              Every migration runs a fast dry-run preview first so you see exact counts of notes, databases, sections, attachments, and rewritten links before writing a single file.
            </p>
          </div>
          <div className="mg-cards" role="list" aria-label="One-click workspace migrators">
            {MIGRATOR_CARDS.map((card) => (
              <article
                key={card.kind}
                role="listitem"
                className={`mg-card${migratingKind === card.kind && preview ? ' is-active' : ''}`}
                data-migrator={card.kind}
              >
                <div className="mg-card-head">
                  <span className="mg-card-mark" aria-hidden="true">
                    <Icon name={card.icon} size={18} />
                  </span>
                  <div>
                    <h3 className="mg-card-title">{card.title}</h3>
                    <div className="mg-card-format">{card.format}</div>
                  </div>
                </div>
                <p className="mg-card-desc">{card.description}</p>
                <ul className="mg-card-features">
                  {card.features.map((feat) => (
                    <li key={feat}>
                      <Icon name="check" size={13} />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
                <div className="mg-card-actions">
                  {card.fileLabel && (
                    <button
                      type="button"
                      className="btn pri small"
                      disabled={!canEdit || previewBusy || importBusy}
                      onClick={() => void startMigrator(card.kind, 'file')}
                    >
                      {card.fileLabel}
                    </button>
                  )}
                  <button
                    type="button"
                    className={card.fileLabel ? 'btn small' : 'btn pri small'}
                    disabled={!canEdit || previewBusy || importBusy}
                    onClick={() => void startMigrator(card.kind, 'folder')}
                  >
                    {card.folderLabel}
                  </button>
                </div>
              </article>
            ))}
          </div>
          {preview && (
            <div className="mg-preview" role="region" aria-label="Migration dry-run preview">
              <div className="mg-preview-head">
                <div>
                  <h3 className="mg-preview-title">Dry-run preview: {MIGRATOR_LABELS[preview.kind]}</h3>
                  <div className="mg-preview-source">{preview.sourceName}</div>
                </div>
                <button
                  type="button"
                  className="btn small quiet"
                  disabled={importBusy}
                  onClick={() => setPreview(null)}
                >
                  Close preview
                </button>
              </div>
              <div className="mg-stats">
                <div className="mg-stat">
                  <span className="mg-stat-val">{preview.noteCount}</span>
                  <span className="mg-stat-lbl">Notes</span>
                </div>
                <div className="mg-stat">
                  <span className="mg-stat-val">{preview.databaseCount}</span>
                  <span className="mg-stat-lbl">Databases</span>
                </div>
                <div className="mg-stat">
                  <span className="mg-stat-val">{preview.sectionCount}</span>
                  <span className="mg-stat-lbl">Sections</span>
                </div>
                <div className="mg-stat">
                  <span className="mg-stat-val">{preview.attachmentCount}</span>
                  <span className="mg-stat-lbl">Attachments</span>
                </div>
                <div className="mg-stat">
                  <span className="mg-stat-val">{preview.rewrittenLinks}</span>
                  <span className="mg-stat-lbl">Rewritten links</span>
                </div>
                {preview.duplicateSkipped > 0 && (
                  <div className="mg-stat">
                    <span className="mg-stat-val">{preview.duplicateSkipped}</span>
                    <span className="mg-stat-lbl">Duplicates skipped</span>
                  </div>
                )}
              </div>
              <div className="mg-target-row">
                <label className="mg-target-label" htmlFor="mg-target-folder">Target folder in vault</label>
                <input
                  id="mg-target-folder"
                  className="input mg-target-input"
                  value={targetFolder}
                  onChange={(e) => setTargetFolder(e.target.value)}
                />
                <button
                  type="button"
                  className="btn small"
                  disabled={previewBusy || importBusy}
                  onClick={() => void refreshMigrationPreview()}
                >
                  {previewBusy ? 'Checking…' : 'Update preview'}
                </button>
              </div>
              {preview.samplePaths.length > 0 && (
                <div className="mg-samples">
                  <div className="mg-samples-head">Sample destination paths</div>
                  <ul className="mg-samples-list">
                    {preview.samplePaths.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </div>
              )}
              {preview.warnings.length > 0 && (
                <div className="mg-warnings">
                  {preview.warnings.join(' ')}
                </div>
              )}
              <div className="mg-preview-foot">
                <span className="setting-hint">
                  Nothing has been written yet. Duplicate files with identical content are skipped automatically.
                </span>
                <button
                  type="button"
                  className="btn pri"
                  disabled={!canEdit || importBusy || previewBusy}
                  onClick={() => void executeMigration()}
                >
                  {importBusy ? 'Importing…' : `Import into ${targetFolder.trim() || preview.targetFolder}`}
                </button>
              </div>
            </div>
          )}
          {importResult && (
            <div className="mg-result-banner" role="status">
              <div className="mg-result-words">
                <span className="mg-result-title">
                  {MIGRATOR_LABELS[importResult.kind]} imported into {importResult.targetFolder}
                </span>
                <span className="mg-result-sub">
                  {importResult.importedPaths.length} notes, {importResult.createdAttachments.length} attachments, {importResult.createdSections.length} Binder sections, {importResult.rewrittenLinks} rewritten links
                  {importResult.duplicateSkipped > 0 ? `, ${importResult.duplicateSkipped} unchanged duplicates skipped` : ''}.
                </span>
              </div>
              <button type="button" className="btn small" onClick={() => setImportResult(null)}>
                Dismiss
              </button>
            </div>
          )}
        </section>
        <section className="fr-import-apps" aria-labelledby="fr-import-apps-h">
          <header className="fr-import-apps-head">
            <h2 id="fr-import-apps-h">From the app you use now</h2>
            <span>Links, folders, tags and tasks come with your notes. Bring them in again later and your changes are kept.</span>
          </header>
          <ImportApps onPick={fromApp} />
        </section>
        <div className="fr-import-grid">
        <div className="fr-import-side">
        <div
          className={`im-drop${over ? ' is-over' : ''}`}
          onDragOver={(e) => (e.preventDefault(), e.stopPropagation(), setOver(true))}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => void drop(e)}
        >
          <div className="im-drop-title">Drop files here</div>
          <div className="im-drop-sub">An email, a PDF, CSV spreadsheets or note files. A folder comes in below.</div>
          <button className="btn pri" style={{ height: 38 }} disabled={!canEdit} onClick={choose}>
            Choose from this PC…
          </button>
          <input ref={mdPick} type="file" accept=".md,.markdown,.mdown,.mkd" multiple hidden onChange={(e) => (e.target.files?.length && void md([...e.target.files]), (e.target.value = ''))} />
          <input ref={mailPick} type="file" accept=".eml,.msg" multiple hidden onChange={(e) => (e.target.files?.length && void landFiles([...e.target.files]), (e.target.value = ''))} />
          <input ref={pdfPick} type="file" accept=".pdf" multiple hidden onChange={(e) => (e.target.files?.length && void landFiles([...e.target.files]), (e.target.value = ''))} />
        </div>
        {last && (
          <div className="fr-import-last">
            <div className="glabel">Last import</div>
            <div className="irow" style={{ borderBottom: 0 }}>
              <span className="gtile xs green" aria-hidden="true"><Icon name="check" size={12} /></span>
              <div>
                <div className="nm">{last.source} → {last.where || 'the top of your notes'} · {last.paths.length} {last.paths.length === 1 ? 'note' : 'notes'} · {when(last.at)}</div>
                <div className="ds">{last.undone ? 'Undone: its notes went to the Bin.' : 'Filed where you said.'}</div>
              </div>
              <span className="ctl">{last.undone ? <span className="tag slate">Undone</span> : <button className="btn" style={{ height: 32 }} disabled={!canEdit} onClick={() => void undoLastImport(vault?.path, last).then(setLast)}>Undo</button>}</span>
            </div>
          </div>
        )}
        </div>
        <div className="fr-import-ways">
        <div className="glabel">Every way in</div>
        <div className="irow">
          <span className="gtile sm slate" aria-hidden="true"><Icon name="mail" size={15} /></span>
          <div><div className="nm">Email</div><div className="ds">A saved email, pasted text, or one from Gmail or Outlook. Lands with who sent it and what it carries.</div></div>
          <span className="ctl">
            <button className="btn" style={{ height: 32 }} disabled={!canEdit} onClick={() => mailPick.current?.click()}>Bring a file in</button>
            <button className="btn" style={{ height: 32 }} disabled={!canEdit} onClick={() => void pasteEmail()}>Paste one</button>
            <button className="btn" style={{ height: 32 }} disabled={!canEdit} onClick={() => void saveFromMail()}>From Gmail or Outlook</button>
          </span>
        </div>
        <div className="irow">
          <span className="gtile sm slate" aria-hidden="true"><Icon name="pdf" size={15} /></span>
          <div><div className="nm">PDF</div><div className="ds">Drop it, or keep one from a project’s folder. A newer copy becomes its next version.</div></div>
          <span className="ctl">
            <button className="btn" style={{ height: 32 }} disabled={!canEdit} onClick={() => pdfPick.current?.click()}>Bring one in</button>
            <button className="btn" style={{ height: 32 }} disabled={!canEdit} onClick={() => void pdfFromProjectFolder()}>From a project folder</button>
          </span>
        </div>
        <div className="irow">
          <span className="gtile sm slate" aria-hidden="true"><Icon name="table" size={15} /></span>
          <div><div className="nm">Spreadsheet (CSV)</div><div className="ds">Each row becomes a note in a folder you pick, plus a table of them.</div></div>
          <span className="ctl"><button className="btn" style={{ height: 32 }} disabled={!canEdit} onClick={() => csv()}>Bring one in</button></span>
        </div>
        <div className="irow">
          <span className="gtile sm slate" aria-hidden="true"><Icon name="file" size={15} /></span>
          <div><div className="nm">Markdown files</div><div className="ds">Kept as notes, filed where you say. Links keep working.</div></div>
          <span className="ctl"><button className="btn" style={{ height: 32 }} disabled={!canEdit} onClick={() => mdPick.current?.click()}>Bring files in</button></span>
        </div>
        <div className="irow">
          <span className="gtile sm slate" aria-hidden="true"><Icon name="folder" size={15} /></span>
          <div><div className="nm">Folder of notes</div><div className="ds">Note or Word files, Apple Notes or OneNote pages. Read where it is, or copied in.</div></div>
          <span className="ctl">
            <button className="btn" style={{ height: 32 }} onClick={() => void window.nv.vault.pick().catch(showError)}>Read where it is</button>
            <button className="btn" style={{ height: 32 }} disabled={!canEdit} onClick={() => setDialog('folder')}>Copy in…</button>
          </span>
        </div>
        </div>
        </div>
        {dialog && <ImportDialog initial={dialog} onClose={() => setDialog(null)} onPair={(source) => (setDialog(null), setPair(source))} />}
        {pair && <PairDialog source={pair} onClose={() => setPair(null)} />}
        </div>
      </div>
    </>
  );
}
