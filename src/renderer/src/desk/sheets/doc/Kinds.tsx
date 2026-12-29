// The files that are neither pages nor sheets: a picture, a film, a sound, a font, a compressed folder. Each takes up its
// page with the thing itself.

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { sizeWords } from '../../../../../shared/assets';
import type { OcrBox } from '../../../../../shared/ocr';
import type { OfficePreview } from '../../../../../shared/office-preview';
import { errorMessage } from '../../../lib/errors';
import { csvRows } from '../../../views/project/fileModel';
import { Btn, None, Tool, Wait } from '../../kit/parts';
import { Sheets, useTable } from './Cells';
import { HeadTools, useRoom, useSpare } from './Frame';
import { Pages, TextPages } from './Pages';
import { Slides } from './Slides';
import { Pics, usePics } from './words';

/** As large as the page allows, and pressed, at its own size. `marks` are words found in it, as parts of the picture. */
export function Picture({ src, alt, marks, onFail }: { src: string; alt: string; marks?: readonly OcrBox[]; onFail?(): void }) {
  const box = useRef<HTMLDivElement>(null);
  const room = useRoom(box);
  const [own, setOwn] = useState<{ w: number; h: number }>();
  const [full, setFull] = useState(false);
  // A small picture is drawn up to three times its size, and no further: past that there is only blur.
  const fits = own && Math.min((room.w - 56) / own.w, (room.h - 56) / own.h, 3);
  const scale = full ? Math.max(1, fits ?? 1) : (fits ?? 1);
  useSpare((wide) => !!own && room.h > 0 && wide > 900 && own.w * Math.min((wide - 56) / own.w, (room.h - 56) / own.h, 3) < wide * 0.72);
  return (
    <div ref={box} className="rd-pdf rd-one-thing" tabIndex={0} role="region" aria-label={alt}>
      <button type="button" className="rd-picture" data-full={full || undefined} title={full ? 'Fit it to the page' : 'See it at its full size'} onClick={() => setFull(!full)}>
        <img src={src} alt={alt} onLoad={(e) => setOwn({ w: e.currentTarget.naturalWidth || 800, h: e.currentTarget.naturalHeight || 600 })} onError={onFail} style={own ? { width: own.w * scale, height: own.h * scale } : { visibility: 'hidden' }} />
        {marks?.map((b, i) => <i key={i} style={{ left: `${b[0] * 100}%`, top: `${b[1] * 100}%`, width: `${b[2] * 100}%`, height: `${b[3] * 100}%` }} />)}
      </button>
    </div>
  );
}

export const Film = ({ src, onFail }: { src: string; onFail?(): void }) => <div className="rd-pdf rd-one-thing"><video className="rd-film" controls src={src} onError={onFail} /></div>;

const clock = (s: number) => { const t = Math.max(0, Math.floor(s)); const h = Math.floor(t / 3600); return `${h ? `${h}:` : ''}${String(Math.floor(t / 60) % 60).padStart(h ? 2 : 1, '0')}:${String(t % 60).padStart(2, '0')}`; };
const BARS = 480;
/** How loud it is all the way through, read at a low rate: it is drawn, not listened to. */
async function shapeOf(src: string): Promise<number[]> {
  const bytes = await (await fetch(src)).arrayBuffer();
  if (bytes.byteLength > 40 * 1024 * 1024) return [];
  const heard = (await new OfflineAudioContext(1, 1, 8000).decodeAudioData(bytes)).getChannelData(0);
  const step = Math.max(1, Math.floor(heard.length / BARS));
  const out = Array.from({ length: Math.min(BARS, Math.ceil(heard.length / step)) }, (_, i) => { let top = 0; for (let k = i * step; k < Math.min(heard.length, (i + 1) * step); k += 3) top = Math.max(top, Math.abs(heard[k])); return top; });
  const most = Math.max(0.02, ...out);
  return out.map((v) => v / most);
}

/** A sound with its shape across the page: pressed anywhere, it plays from there. */
export function Sound({ src, name, onFail, from }: { src: string; name: string; onFail?(): void; from?(): number | null }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [bars, setBars] = useState<number[]>();
  const [at, setAt] = useState(0);
  const [long, setLong] = useState(0);
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    setBars(undefined);
    void shapeOf(src).then((b) => live && setBars(b), () => live && setBars([]));
    return () => void (live = false);
  }, [src]);
  useSpare(true);
  const go = (t: number) => void (audio.current && (audio.current.currentTime = Math.max(0, Math.min(long, t))));
  const play = () => void (audio.current?.paused ? audio.current.play().catch(() => undefined) : audio.current?.pause());
  const part = long ? at / long : 0;
  return (
    <div className="rd-pdf rd-sound">
      <h2 className="d-title">{name}</h2>
      <div
        className="rd-wave"
        role="slider"
        tabIndex={0}
        aria-label="Where it is up to"
        aria-valuemin={0}
        aria-valuemax={Math.round(long)}
        aria-valuenow={Math.round(at)}
        aria-valuetext={`${clock(at)} of ${clock(long)}`}
        onPointerDown={(e) => { const r = e.currentTarget.getBoundingClientRect(); go(((e.clientX - r.left) / r.width) * long); }}
        onKeyDown={(e) => { const d = { ArrowRight: 5, ArrowLeft: -5, PageUp: 30, PageDown: -30 }[e.key]; if (d) (e.preventDefault(), go(at + d)); else if (e.key === ' ') (e.preventDefault(), play()); }}
      >
        <svg viewBox={`0 0 ${BARS} 100`} preserveAspectRatio="none" aria-hidden="true">
          {(bars?.length ? bars : Array.from({ length: BARS }, () => 0.02)).map((v, i, all) => { const h = Math.max(1.2, v * 96); const w = BARS / all.length; return <rect key={i} data-past={i / all.length < part || undefined} x={i * w + w * 0.2} width={w * 0.6} y={50 - h / 2} height={h} />; })}
        </svg>
      </div>
      <div className="rd-plays">
        <Btn kind="main" onClick={play}>{on ? 'Pause' : 'Play'}</Btn>
        <Tool icon="undo" name="Back ten seconds" onClick={() => go(at - 10)} />
        <Tool icon="redo" name="On ten seconds" onClick={() => go(at + 10)} />
        <span className="d-count">{clock(at)} of {clock(long)}</span>
      </div>
      <audio
        ref={audio}
        src={src}
        onError={onFail}
        onPlay={() => setOn(true)}
        onPause={() => setOn(false)}
        onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
        onDurationChange={(e) => setLong(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
        onLoadedMetadata={(e) => {
          const t = from?.() ?? null;
          if (t === null) return;
          e.currentTarget.currentTime = t;
          void e.currentTarget.play().catch(() => undefined);
        }}
      />
    </div>
  );
}

const CSV = /\.[ct]sv$/i;
/** A file of plain words, on pages; or a table kept as one, ruled. */
export function PlainFile({ id, name, text, cut, find }: { id: string; name: string; text: string; cut?: boolean; find?: string }) {
  return CSV.test(name) ? <Table id={id} text={text} find={find} /> : <TextPages id={id} text={text} cut={cut} find={find} />;
}
function Table({ id, text, find }: { id: string; text: string; find?: string }) {
  const rows = useMemo(() => csvRows(text.replace(/^\ufeff/, ''), 20_000), [text]);
  const table = useTable(rows);
  return <Sheets id={id} book={table} own find={find} />;
}

/** A kind of file Ironleaf keeps and can't show: what it is, the way to open it, and what is known about it. */
export const Unshown = ({ name, kind, act, look, children }: { name: string; kind: string; act?: ReactNode; look?: ReactNode; children?: ReactNode }) => (
  <div className="d-fill d-scroll rd-unshown">
    <div>
      <h2 className="d-title">{name}</h2>
      <p className="d-lede">{kind}. {children ?? 'It opens in its own program.'}</p>
      {act}
    </div>
    {look && <div className="pl-look">{look}</div>}
  </div>
);

export const fontFile = /\.(ttf|otf|woff2?)$/i;
let fonts = 0;
const LINES = ['The quick brown fox jumps over the lazy dog', 'Sphinx of black quartz, judge my vow', 'Pack my box with five dozen liquor jugs'];
/** A font, set large in its own letters. */
export function Specimen({ load, name, id }: { load(): Promise<ArrayBuffer>; name: string; id: string }) {
  const [font, setFont] = useState<string | null>();
  useEffect(() => {
    let live = true;
    let made: FontFace | undefined;
    const called = `Shown ${(fonts += 1)}`;
    void load().then((b) => new FontFace(called, b).load()).then((f) => { if (live) (document.fonts.add((made = f)), setFont(called)); }).catch(() => live && setFont(null));
    return () => { live = false; if (made) document.fonts.delete(made); };
  }, [id]);
  if (font === null) return <div className="d-fill d-page"><None title="This font couldn’t be read here." /></div>;
  if (!font) return <Wait name="Reading it" />;
  return (
    <div className="rd-pdf rd-font" style={{ fontFamily: `"${font}"` }} data-lint="quiet">
      <h2 className="d-title">{name}</h2>
      <p className="rd-font-big">Aa Bb Cc</p>
      <p className="rd-font-all">ABCDEFGHIJKLMNOPQRSTUVWXYZ<br />abcdefghijklmnopqrstuvwxyz<br />0123456789 &amp; ! ? @ $ % ( ) [ ] / * + = “ ” ‘ ’</p>
      {[64, 44, 30, 21, 15].map((s, i) => <p key={s} style={{ fontSize: s }}><small>{s}</small>{LINES[i % LINES.length]}</p>)}
    </div>
  );
}

function Inside({ id, got }: { id: string; got: Extract<OfficePreview, { kind: 'zip' }> }) {
  const rows = useMemo(() => [['Name', 'Folder', 'Size'], ...got.files.map((f) => [f.name.split('/').pop()!, f.name.split('/').slice(0, -1).join(' / '), sizeWords(f.size)])], [got]);
  const table = useTable(rows);
  return (
    <>
      <HeadTools><span className="pl-pageno">{got.files.length + got.more === 1 ? 'One file inside' : `${(got.files.length + got.more).toLocaleString('en-AU')} files inside`}</span></HeadTools>
      <Sheets id={id} book={table} own />
    </>
  );
}

/** A Word, Excel or PowerPoint file, or a compressed folder, read on this PC. */
export function Office({ file, project, stamp, find }: { file: string; project?: string; stamp?: number; find?: string }) {
  const [doc, setDoc] = useState<OfficePreview | null>(null);
  const [wrong, setWrong] = useState('');
  useEffect(() => {
    let live = true;
    setDoc(null);
    setWrong('');
    window.nv.files.officePreview(file, project).then((d) => live && setDoc(d), (e) => live && setWrong(errorMessage(e)));
    return () => void (live = false);
  }, [file, project, stamp]);
  const pics = usePics(doc?.kind === 'word' ? doc.pics : undefined);
  const id = `${project ?? ''}\n${file}`;
  if (wrong) return <div className="d-fill d-page"><None title="It couldn’t be read here.">{wrong}</None></div>;
  if (!doc) return <Wait name="Reading it" />;
  if (doc.kind === 'word') return <Pics value={pics}><Pages id={id} sections={doc.sections} cut={doc.cut} find={find} /></Pics>;
  if (doc.kind === 'slides') return <Slides id={id} deck={doc} find={find} />;
  if (doc.kind === 'zip') return <Inside id={id} got={doc} />;
  return <Sheets id={id} book={doc} find={find} />;
}
