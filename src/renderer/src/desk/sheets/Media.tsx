// A picture, a document, sound or video from among the notes, with what is known about it on the page beside it. A PDF
// opens in the reader (views/pdf).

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
import { csvRows, viewerFor } from '../../views/project/fileModel';
import { PdfView } from '../../views/pdf/PdfView';
import { Btn, None, SheetPage, Wait } from '../kit/parts';
import { bareName } from './assets/Art';
import { Details } from './assets/Details';
import { Beside, called, Fact, Facts } from './places/parts';
import { Cells, Office, Picture } from './places/Shown';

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
  if (text === null) return <None title="It couldn’t be read here." act={open} />;
  if (text === undefined) return <Wait name="Reading it" />;
  return /\.[ct]sv$/i.test(path) ? <Cells rows={csvRows(text, 400)} name={A.nameOf(path)} /> : <pre className="pl-plain">{text}</pre>;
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

function Other({ tab }: { tab: TabState }) {
  const path = tab.path!;
  const name = A.nameOf(path);
  const marks = useFound(path);
  const stamp = useApp((s) => s.filesRevision);
  const [known, setKnown] = useState<AssetEntry | null>();
  useEffect(() => {
    let live = true;
    void window.nv.assets.details(path).then((d) => live && setKnown(d), () => live && setKnown(null));
    return () => void (live = false);
  }, [path, stamp]);
  const open = <Btn onClick={() => void A.openInDefaultApp(path)}>Open in its program</Btn>;
  return (
    <SheetPage
      tab={tab}
      room="wide"
      title={bareName(name)}
      acts={open}
      menu={() => [
        { label: 'Show it among your files', icon: 'assets', run: () => (setAssets({ section: { kind: 'all' }, kind: 'all', selected: path, query: '' }), A.openAssets()) },
        { separator: true },
        ...fileMenu(path),
      ]}
    >
      <Beside stay name="What is known about it" look={known ? <Details a={known} page /> : known === null && <Plainly path={path} />}>
        {isImage(path) ? (
          <Picture src={`${fileUrl(path)}?v=${stamp}`} alt={known?.alt ?? name} marks={marks} />
        ) : isVideo(path) ? (
          <video className="pl-film" controls src={fileUrl(path)} />
        ) : isAudio(path) ? (
          // Opened from a moment of a meeting's recording, it plays from there.
          <audio className="pl-sound" controls src={fileUrl(path)} onLoadedMetadata={(e) => {
            const at = takeWaiting(path);
            if (at === null) return;
            e.currentTarget.currentTime = at;
            void e.currentTarget.play().catch(() => undefined);
          }} />
        ) : canPreviewOffice(path) ? (
          <Office file={path} />
        ) : ['text', 'csv'].includes(viewerFor(path.split('.').pop()!)) ? (
          <Plain path={path} stamp={stamp} open={open} />
        ) : (
          <None title="It opens in its own program." act={open}>Ironleaf keeps this kind of file but can’t show what is in it.</None>
        )}
      </Beside>
    </SheetPage>
  );
}

export function MediaSheet({ tab }: { tab: TabState; focused: boolean }) {
  return isPdf(tab.path!) ? <PdfView tab={tab} /> : <Other key={tab.path} tab={tab} />;
}
