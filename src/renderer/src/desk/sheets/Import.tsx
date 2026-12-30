// Import: what you have somewhere else, brought in. Files dropped anywhere on the page come in; other apps each have a way
// (import/ways.ts), and what will happen is shown before anything is written.

import { useEffect, useRef, useState, type DragEvent } from 'react';
import { plural } from '../../../../shared/words';
import type { MenuItem } from '../../components/Menu';
import { takeImportHint } from '../../components/FirstRun';
import { whenAgo } from '../../lib/projectLook';
import { importCsv } from '../../state/importCsv';
import { importMarkdownFiles, loadLastImport, markUndone, saveLastImport, undoLastImport, type LastImport } from '../../state/imports';
import { landFiles, pasteEmail, pdfFromProjectFolder, saveFromMail } from '../../state/intake';
import { showError, toast, useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { Btn, Part, Row, Rows, SheetPage, Word } from '../kit/parts';
import { Bring } from './import/Bring';
import { Plainer } from './places/Plainer';
import { WAYS, type Way } from './import/ways';

type WayId = keyof typeof WAYS;
const APPS: WayId[] = ['notion', 'onenote', 'vault', 'evernote', 'apple', 'keep', 'logseq', 'roam', 'readwise'];
const TAKES = '.eml,.msg,.pdf,.csv,.md,.markdown,.mdown,.mkd';
const readWhereItIs: MenuItem = { label: 'Read them where they are, without copying', icon: 'folderOpen', run: () => void window.nv.vault.pick().catch(showError) };

export function ImportSheet({ tab }: { tab: TabState; focused: boolean }) {
  const vault = useApp((s) => s.vault?.path);
  const canEdit = useApp((s) => s.canEdit);
  const [last, setLast] = useState<LastImport | null>(null);
  const [way, setWay] = useState<Way | null>(null);
  const [over, setOver] = useState(false);
  const files = useRef<HTMLInputElement>(null);
  useEffect(() => setLast(loadLastImport(vault)), [vault]);
  // Sent here for one app (the welcome, Today's guide): its way opens at once.
  useEffect(() => {
    const hint = takeImportHint();
    if (hint && hint in WAYS) setWay(WAYS[hint as WayId]);
  }, []);

  const made = (paths: string[], where: string, source: string, kept?: Pick<LastImport, 'notes' | 'keeper'>) => {
    const v = { source, where, paths, at: Date.now(), ...kept };
    saveLastImport(vault, v);
    setLast(v);
  };
  /** Each to the way in that handles it; one spreadsheet at a time, since each asks for its own folder. */
  const take = async (list: File[]) => {
    const of = (re: RegExp) => list.filter((f) => re.test(f.name));
    const [sheets, notes, mail] = [of(/\.csv$/i), of(/\.(md|markdown|mdown|mkd)$/i), of(/\.(eml|msg|pdf)$/i)];
    // Another app's own kind of file comes in through that app, where it is looked over first.
    if (of(/\.(mht|mhtml|one|onepkg)$/i).length) return setWay(WAYS.onenote);
    if (of(/\.enex$/i).length) return setWay(WAYS.evernote);
    if (!sheets.length && !notes.length && !mail.length) return toast('Emails, PDFs, spreadsheets saved as CSV and Markdown notes come in here. For a folder, use A folder of pages.');
    try {
      for (const f of sheets) await importCsv({ picked: { name: f.name, text: await f.text() }, onDone: (paths, where, source) => made(paths, where, source) });
      if (notes.length) await importMarkdownFiles(await Promise.all(notes.map(async (f) => ({ name: f.name, text: await f.text() }))), made);
      if (mail.length) await landFiles(mail);
    } catch (err) {
      showError(err);
    }
  };
  const drag = {
    onDragOver: (e: DragEvent) => {
      if (!canEdit || !e.dataTransfer.types.includes('Files')) return;
      e.preventDefault();
      e.stopPropagation();
      setOver(true);
    },
    onDragLeave: (e: DragEvent) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false),
    onDrop: (e: DragEvent) => {
      if (!canEdit) return;
      e.preventDefault();
      e.stopPropagation();
      setOver(false);
      void take([...e.dataTransfer.files]);
    },
  };
  const row = (id: WayId, menu?: MenuItem[]) => <Row key={id} name={WAYS[id].name} say={WAYS[id].what} onOpen={() => canEdit && setWay(WAYS[id])} menu={menu && (() => menu)} />;
  return (
    <SheetPage
      tab={tab}
      room="wide"
      title="Import"
      lede={canEdit ? 'Bring in what you have somewhere else. You see what will happen first, and you can undo it.' : 'These notes can only be read just now, so nothing can be brought in.'}
      acts={<Btn kind="main" disabled={!canEdit} onClick={() => files.current?.click()}>Choose files</Btn>}
    >
      <div className="pl-drop" data-over={over || undefined} {...drag}>
        {last && (
          <p className="d-said pl-note">
            {last.undone ? 'Undone: ' : 'Last time: '}{plural(last.notes ?? last.paths.length, 'note')} from {last.source}, into {last.where || 'the top of your notes'}, {whenAgo(last.at)}.{' '}
            {!last.undone && <Word disabled={!canEdit} onClick={() => void undoLastImport(vault, last).then(setLast, showError)}>Undo it</Word>}
          </p>
        )}
        {last && !last.undone && <Plainer paths={last.paths} />}
        <div className="d-spread">
          <Part name="From another app">
            <Rows name="Apps notes come in from">
              {APPS.map((id) => row(id, id === 'vault' ? [readWhereItIs] : id === 'notion' ? [{ label: 'Bring in a newer export, keeping your changes', icon: 'refresh', run: () => setWay(WAYS.again) }] : undefined))}
            </Rows>
          </Part>
          <Part name="From this PC">
            <Rows name="What comes in from this PC">
              <Row name="Files" say="Emails, PDFs, spreadsheets or Markdown notes, dropped anywhere on this page or chosen" onOpen={() => canEdit && files.current?.click()} />
              <Row name="An email, pasted" say="All of it, with who it is from if you have that" onOpen={() => canEdit && void pasteEmail()} />
              <Row name="An email from Gmail or Outlook" say="Chosen from the ones that came lately" onOpen={() => canEdit && void saveFromMail()} />
              <Row name="A PDF from a project’s folder" say="A newer copy becomes its next version" onOpen={() => canEdit && void pdfFromProjectFolder()} />
              {row('folder', [readWhereItIs])}
              {row('elsewhere')}
            </Rows>
          </Part>
        </div>
        {over && <p className="pl-letgo">Let go to bring them in</p>}
      </div>
      <input ref={files} type="file" accept={TAKES} multiple hidden onChange={(e) => (void take([...(e.target.files ?? [])]), (e.target.value = ''))} />
      {way && <Bring key={way.name} way={way} onClose={() => setWay(null)} onMade={({ paths, where, from, ...kept }) => made(paths, where, from ?? way.name, kept)} onUndone={() => setLast((v) => v && markUndone(vault, v))} />}
    </SheetPage>
  );
}
