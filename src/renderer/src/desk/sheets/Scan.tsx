// Scan: a photo of a page made into a page. Its corners are found and can be moved, the result is shown beside it, and
// one press files it. Several pages make one PDF. All of it happens on this PC (scan/page.ts, src/main/scan.ts).

import { useEffect, useMemo, useRef, useState } from 'react';
import type { WaitingScan } from '../../../../main/scan';
import { plural } from '../../../../shared/words';
import { pickFolder } from '../../components/Pickers';
import * as A from '../../state/actions';
import { showError, toast, useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { Btn, Field, None, Part, PickOne, Row, Rows, SheetPage, Tool } from '../kit/parts';
import { whenWords } from './note/Past';
import { Beside, called } from './places/parts';
import { findPage, flatten, loadImage, toJpeg, WHOLE, type Cut } from './scan/page';
import { Photo } from './scan/Photo';

interface Page {
  jpg: Uint8Array;
  url: string;
  from?: string;
}

export function ScanSheet({ tab }: { tab: TabState; focused: boolean }) {
  const folders = useApp((s) => s.folders);
  const canEdit = useApp((s) => s.canEdit);
  const [waiting, setWaiting] = useState<WaitingScan[]>([]);
  const [photo, setPhoto] = useState<{ img: HTMLImageElement; from?: string } | null>(null);
  const [cut, setCut] = useState<Cut>({ quad: WHOLE, turns: 0, look: 'clean', contrast: 0 });
  const [result, setResult] = useState('');
  const [pages, setPages] = useState<Page[]>([]);
  const [name, setName] = useState('');
  const [folder, setFolder] = useState('');
  const [format, setFormat] = useState<'pdf' | 'jpg'>('pdf');
  const [busy, setBusy] = useState(false);
  const [filed, setFiled] = useState<{ path: string; state: 'reading' | 'done' | 'none'; text: string } | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  const load = () => void window.nv.scanner.waiting().then((w) => setWaiting(Array.isArray(w) ? w : []), () => setWaiting([]));
  useEffect(() => {
    load();
    return window.nv.scanner.onArrived(() => {
      load();
      toast('A page arrived from your phone.');
    });
  }, []);
  // The words on what was filed last, as they are read.
  const reading = filed?.state === 'reading' ? filed.path : null;
  useEffect(() => {
    if (!reading) return;
    const ask = () => void window.nv.scanner.words(reading).then((w) => setFiled((f) => (f?.path === reading ? { path: reading, ...w } : f)), () => undefined);
    ask();
    return window.nv.scanner.onWords((i) => i.path === reading && i.state === 'done' && ask());
  }, [reading]);
  // Drawn again a moment after the corners or the look settle.
  useEffect(() => {
    if (!photo) return setResult('');
    const t = setTimeout(() => setResult(flatten(photo.img, cut, 900).toDataURL('image/jpeg', 0.8)), 120);
    return () => clearTimeout(t);
  }, [photo, cut]);

  const open = async (from: Blob | WaitingScan) => {
    try {
      const sent = from instanceof Blob ? null : from;
      const img = await loadImage(from instanceof Blob ? from : new Blob([(await window.nv.scanner.read(from.id)) as BlobPart]));
      setPhoto({ img, from: sent?.id });
      setCut((c) => ({ quad: findPage(img), turns: 0, look: c.look, contrast: 0 }));
      setName((n) => n || (sent ? sent.words : (from as File).name.replace(/\.[^.]+$/, '')));
    } catch (err) {
      showError(err);
    }
  };
  const made = async (): Promise<Page[]> => {
    if (!photo) return pages;
    const c = flatten(photo.img, cut);
    return [...pages, { jpg: await toJpeg(c), url: c.toDataURL('image/jpeg', 0.6), from: photo.from }];
  };
  const add = async () => {
    setPages(await made());
    setPhoto(null);
  };
  const file = async () => {
    setBusy(true);
    try {
      const list = await made();
      const r = await window.nv.scanner.file({ name, folder, format: list.length > 1 ? 'pdf' : format, pages: list.map((p) => p.jpg), from: list.flatMap((p) => p.from ?? []) });
      setFiled({ path: r.path, state: 'reading', text: '' });
      setPages([]);
      setPhoto(null);
      setName('');
      load();
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };
  const places = useMemo(() => folders.filter((f) => !f.startsWith('.') && !/(^|\/)(private|locked)\b/i.test(f)), [folders]);
  const count = pages.length + (photo ? 1 : 0);
  const choose = <Btn kind={count ? undefined : 'main'} onClick={() => picker.current?.click()}>{count ? 'Open another photo' : 'Open a photo'}</Btn>;

  const phone = waiting.length > 0 && (
    <Part name="From your phone" count={waiting.length}>
      <Rows name="Pages from your phone">
        {waiting.map((w) => (
          <Row
            key={w.id}
            name={w.words || 'A page'}
            facts={[whenWords(w.at)]}
            on={photo?.from === w.id}
            onOpen={() => void open(w)}
            menu={() => [{ label: 'Throw it away', icon: 'trash', danger: true, run: () => void window.nv.scanner.drop(w.id).then(load, showError) }]}
          />
        ))}
      </Rows>
    </Part>
  );
  const done = filed && (
    <p className="d-said pl-note" role="status">
      <button type="button" className="d-link" onClick={() => A.openPath(filed.path)}>{called(A.titleOf(filed.path))}</button> is filed.{' '}
      {filed.state === 'reading' ? 'Its words are being read, so you can find it by them.' : filed.state === 'none' ? 'No words were found on it.' : <>Find finds it by the {plural(filed.text.split('\n').filter((l) => l.trim()).length, 'line')} of words on it. <button type="button" className="d-link" onClick={() => void navigator.clipboard.writeText(filed.text).then(() => toast('The words on the page are copied.'), showError)}>Copy the text</button></>}
    </p>
  );
  return (
    <SheetPage tab={tab} room="wide" title="Scan" lede="A photo of a page, squared up, cleaned and filed. It never leaves this PC." acts={count > 0 && choose}>
      <input ref={picker} type="file" accept="image/*" hidden onChange={(e) => (e.target.files?.[0] && void open(e.target.files[0]), (e.target.value = ''))} />
      {done}
      {!count ? (
        <>
          {phone}
          {!phone && !filed && <None title="No page yet." act={choose}>Open a photo from this PC, or choose Scan a page on your phone and it waits here.</None>}
        </>
      ) : (
        <Beside
          stay
          name="The page as it will be filed"
          look={
            <form className="pl-form" onSubmit={(e) => (e.preventDefault(), void file())}>
              {result && <img className="pl-scanned" src={result} alt="How the page will look" />}
              {photo && (
                <>
                  <PickOne name="How it is cleaned" of={[{ id: 'clean', label: 'Clean page' }, { id: 'mono', label: 'Black and white' }, { id: 'photo', label: 'As taken' }]} value={cut.look} onChange={(look) => setCut((c) => ({ ...c, look }))} />
                  <Field name="Contrast"><input type="range" className="pl-range" min={-50} max={80} value={cut.contrast} onChange={(e) => setCut((c) => ({ ...c, contrast: Number(e.target.value) }))} /></Field>
                </>
              )}
              <Field name="Called"><input className="d-box" value={name} placeholder="Scan and today’s date" onChange={(e) => setName(e.target.value)} /></Field>
              <Field name="Goes in"><button type="button" className="d-pick" onClick={() => void pickFolder(places).then((f) => f !== null && setFolder(f))}>{folder || 'The top of your notes'}</button></Field>
              {count === 1 && <PickOne<'pdf' | 'jpg'> name="File it as" of={[{ id: 'pdf', label: 'A PDF' }, { id: 'jpg', label: 'A picture' }]} value={format} onChange={setFormat} />}
              <div className="pl-acts">
                <Btn kind="main" type="submit" disabled={busy || !canEdit}>{count > 1 ? `File ${count} pages as one PDF` : 'File it'}</Btn>
                {photo && <Btn disabled={busy} onClick={() => void add()}>Add another page</Btn>}
              </div>
            </form>
          }
        >
          {photo ? (
            <>
              <p className="d-said pl-note">Drag any corner that is off the page.</p>
              <Photo src={photo.img.src} quad={cut.quad} onQuad={(next) => setCut((c) => ({ ...c, quad: next(c.quad) }))} />
              <div className="pl-acts">
                <Tool icon="undo" name="Turn left" onClick={() => setCut((c) => ({ ...c, turns: c.turns - 1 }))} />
                <Tool icon="undo" className="pl-flip" name="Turn right" onClick={() => setCut((c) => ({ ...c, turns: c.turns + 1 }))} />
                <Btn kind="quiet" onClick={() => setCut((c) => ({ ...c, quad: findPage(photo.img) }))}>Find the page</Btn>
                <Btn kind="quiet" onClick={() => setCut((c) => ({ ...c, quad: WHOLE }))}>Whole photo</Btn>
              </div>
            </>
          ) : (
            <p className="d-said pl-note">Open the next photo, or file what is here.</p>
          )}
          {pages.length > 0 && (
            <Part name="Pages so far" count={pages.length}>
              <ol className="pl-wall" data-small>
                {pages.map((p, i) => (
                  <li key={p.url} className="pl-sheetlet">
                    <img src={p.url} alt={`Page ${i + 1}`} />
                    <span>Page {i + 1}</span>
                    <Tool icon="close" size={14} name={`Take out page ${i + 1}`} onClick={() => setPages((l) => l.filter((x) => x !== p))} />
                  </li>
                ))}
              </ol>
            </Part>
          )}
          {phone}
        </Beside>
      )}
    </SheetPage>
  );
}
