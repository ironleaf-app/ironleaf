// A picture, a document, sound or video from among the notes, filling its page, with what is known about it in a column
// beside it. A PDF opens in the reader (views/pdf).

import { useEffect, useState, type ReactNode } from 'react';
import type { AssetEntry } from '../../../../shared/assets';
import type { OcrBox } from '../../../../shared/ocr';
import { canPreviewOffice } from '../../../../shared/office-preview';
import { parsePdfAnchor } from '../../../../shared/pdf-highlights';
import type { LineContext } from '../../../../shared/types';
import { fileUrl, isAudio, isImage, isPdf, isVideo } from '../../lib/resolve';
import * as A from '../../state/actions';
import { searchWords } from '../../state/fileSearch';
import { onReveal, takeReveal } from '../../state/layout';
import { fileMenu } from '../../state/menus';
import { takeWaiting } from '../../state/playback';
import { useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { setAssets } from '../../views/assets/store';
import { kindWords, viewerFor } from '../../views/project/fileModel';
import { PdfView } from '../../views/pdf/PdfView';
import { openPicture } from '../../parts/photo/open';
import { PhotoSays } from '../../parts/photo/Says';
import { isPrivatePath } from '../../../../shared/private';
import { isOcrImage } from '../../../../shared/ocr';
import { Btn, None, Wait } from '../kit/parts';
import { saidName } from './assets/Art';
import { Details } from './assets/Details';
import { FileFrame } from './doc/Frame';
import { Film, fontFile, Office, Picture, PlainFile, Sound, Specimen, Unshown } from './doc/Kinds';
import { called, Fact, Facts } from './places/parts';

/** Opened from search: where the words looked for stand in the picture. */
function useFound(path: string): OcrBox[] | undefined {
  const [marks, setMarks] = useState<OcrBox[]>();
  useEffect(() => {
    if (!isImage(path)) return;
    let live = true;
    const look = () => {
      const at = takeReveal(path)?.heading;
      const words = searchWords((at && parsePdfAnchor(at).find) || '').map((w) => w.toLowerCase());
      if (!words.length) return setMarks(undefined);
      void window.nv.ocr.lines(path).then((lines) => live && setMarks(lines?.flatMap((l) => (l.words.length ? l.words : [{ text: l.text, box: l.box }]).filter((w) => words.some((x) => w.text.toLowerCase().includes(x))).map((w) => w.box))), () => undefined);
    };
    look();
    const off = onReveal((p) => p === path && look());
    return () => {
      live = false;
      off();
    };
  }, [path]);
  return marks;
}

/** Words and tables, as they are in the file. */
function Plain({ path, stamp, open }: { path: string; stamp: number; open: ReactNode }) {
  const [text, setText] = useState<string | null>();
  useEffect(() => {
    let live = true;
    void fetch(fileUrl(path)).then((r) => r.text()).then((t) => live && setText(t), () => live && setText(null));
    return () => void (live = false);
  }, [path, stamp]);
  if (text === null) return <div className="d-fill d-page"><None title="It couldn’t be read here." act={open} /></div>;
  if (text === undefined) return <Wait name="Reading it" />;
  return <PlainFile id={path} name={path} text={text} />;
}

/** What is known of a file kept outside Files and pictures: where it is and what shows it. */
function Plainly({ path }: { path: string }) {
  const [from, setFrom] = useState<LineContext[]>([]);
  useEffect(() => void window.nv.index.backlinks(path).then(setFrom, () => undefined), [path]);
  return (
    <Facts>
      <Fact name="Kept in"><button type="button" className="d-link" onClick={() => A.revealInExplorer(path)}>{path.split('/').slice(0, -1).join(' / ') || 'The top of your notes'}</button></Fact>
      <Fact name="Used in">{from.length ? <span className="pl-labels">{[...new Set(from.map((b) => b.source))].map((p) => <button key={p} type="button" className="d-link" onClick={(e) => A.openPath(p, { where: A.whereOf(e) })}>{called(A.titleOf(p))}</button>)}</span> : 'Nothing yet.'}</Fact>
    </Facts>
  );
}

/** What is known about a file, for the column beside it. */
function useKnown(path: string): { known: AssetEntry | null | undefined; look: ReactNode } {
  const stamp = useApp((s) => s.filesRevision);
  const [known, setKnown] = useState<AssetEntry | null>();
  useEffect(() => {
    let live = true;
    void window.nv.assets.details(path).then((d) => live && setKnown(d), () => live && setKnown(null));
    return () => void (live = false);
  }, [path, stamp]);
  return { known, look: known ? <Details a={known} page /> : known === null ? <Plainly path={path} /> : null };
}

function Other({ tab }: { tab: TabState }) {
  const path = tab.path!;
  const name = A.nameOf(path);
  const marks = useFound(path);
  const stamp = useApp((s) => s.filesRevision);
  const { known, look } = useKnown(path);
  const ext = path.split('.').pop()!.toLowerCase();
  const src = fileUrl(path);
  const open = <Btn onClick={() => void A.openInDefaultApp(path)}>Open in its program</Btn>;
  const says = isOcrImage(ext) && !isPrivatePath(path);
  const shown = isImage(path) ? (
    <Picture src={`${src}?v=${stamp}`} alt={known?.alt ?? saidName(name)} marks={marks} />
  ) : isVideo(path) ? (
    <Film src={src} />
  ) : isAudio(path) ? (
    // Opened from a moment of a meeting's recording, it plays from there.
    <Sound src={src} name={saidName(name)} from={() => takeWaiting(path)} />
  ) : canPreviewOffice(path) ? (
    <Office file={path} stamp={known?.mtime} />
  ) : fontFile.test(path) ? (
    <Specimen id={`${path} ${stamp}`} name={saidName(name)} load={() => fetch(src).then((r) => r.arrayBuffer())} />
  ) : ['text', 'csv'].includes(viewerFor(ext)) ? (
    <Plain path={path} stamp={stamp} open={open} />
  ) : (
    <Unshown name={saidName(name)} kind={kindWords(ext)} act={open} look={look} />
  );
  return (
    <FileFrame
      tab={tab}
      name={saidName(name)}
      acts={open}
      menu={() => [
        { label: 'Show it among your files', icon: 'assets', run: () => (setAssets({ section: { kind: 'all' }, kind: 'all', selected: path, query: '' }), A.openAssets()) },
        ...(says ? [{ label: 'What it says…', icon: 'eye' as const, run: () => openPicture(path) }] : []),
        { separator: true },
        ...fileMenu(path),
      ]}
      look={shown.type === Unshown ? null : look}
      foot={says && <PhotoSays key={path} path={path} />}
    >
      {shown}
    </FileFrame>
  );
}

function Pdf({ tab }: { tab: TabState }) {
  const { look } = useKnown(tab.path!);
  return <PdfView tab={tab} look={look} />;
}

export function MediaSheet({ tab }: { tab: TabState; focused: boolean }) {
  return isPdf(tab.path!) ? <Pdf key={tab.path} tab={tab} /> : <Other key={tab.path} tab={tab} />;
}
