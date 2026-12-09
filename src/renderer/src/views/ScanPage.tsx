// SPDX-License-Identifier: AGPL-3.0-or-later
// The document scanner (3.1 wave D, 9 Dec 2026, item #6; src/shared/scan.ts, src/main/scan.ts): a photo of a page, sent
// from the phone's "Scan a page" or opened from this PC, is squared up (drag its four corners to the page's edges),
// turned, cleaned (contrast, or crisp black and white) and filed as a PDF or a picture into any folder, record or room.
// Several pages make one PDF. All the picture work happens here on a canvas; nothing leaves this PC. Once filed, the
// words on the pages are read on this PC (3.1, src/main/ocr-scan.ts), so search finds the scan and "Copy the text" has
// them.

import { errorMessage } from '../lib/errors';
import { plural } from '../../../shared/words';
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { WaitingScan } from '../../../main/scan';
import { findPageCorners, flatSize, orderCorners, warpPage, type Pt } from '../../../shared/scan';
import { Icon } from '../components/Icon';
import { PageHead } from '../components/PageHead';
import { PageEmpty } from '../components/PageStates';
import { RoomStats } from '../components/RoomStats';
import * as A from '../state/actions';
import { toast, useApp } from '../state/store';

type Look = 'photo' | 'clean' | 'mono';
const LOOKS: { id: Look; label: string }[] = [
  { id: 'photo', label: 'As taken' },
  { id: 'clean', label: 'Clean page' },
  { id: 'mono', label: 'Black and white' },
];
type Quad = [Pt, Pt, Pt, Pt];
const START: Quad = [
  { x: 0.04, y: 0.04 },
  { x: 0.96, y: 0.04 },
  { x: 0.96, y: 0.96 },
  { x: 0.04, y: 0.96 },
];
const CORNER_WORDS = ['top left', 'top right', 'bottom right', 'bottom left'];

interface Source {
  img: HTMLImageElement;
  /** A phone page waiting in the scanner (removed once filed). */
  from?: string;
  name: string;
}

const plain = (err: unknown, fallback: string) => errorMessage(err) || fallback;

function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('That picture couldn’t be opened.'));
    img.src = url;
  });
}

/** The page flattened from its four corners, turned, and given its look, on a new canvas. */
export function flatten(img: HTMLImageElement, quad: Quad, turns: number, look: Look, contrast: number, max = 2200): HTMLCanvasElement {
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const q = quad.map((p) => ({ x: p.x * W, y: p.y * H })) as Quad;
  const { w, h } = flatSize(q, max);
  const src = document.createElement('canvas');
  src.width = W;
  src.height = H;
  const sctx = src.getContext('2d', { willReadFrequently: true })!;
  sctx.drawImage(img, 0, 0);
  const sd = sctx.getImageData(0, 0, W, H).data;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const octx = out.getContext('2d')!;
  const od = octx.createImageData(w, h);
  // Squared up in the shared half (src/shared/scan.ts): corners put in page order, then sampled smoothly.
  od.data.set(warpPage(sd, W, H, q, w, h));
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = 0.299 * od.data[i * 4] + 0.587 * od.data[i * 4 + 1] + 0.114 * od.data[i * 4 + 2];
  if (look !== 'photo' || contrast !== 0) {
    // Levels from the page itself: the darkest 2% become ink, the paper (the 90th percentile) becomes white.
    const hist = new Uint32Array(256);
    for (let i = 0; i < lum.length; i++) hist[lum[i] | 0]++;
    const at = (f: number) => {
      let n = 0;
      for (let v = 0; v < 256; v++) if ((n += hist[v]) >= lum.length * f) return v;
      return 255;
    };
    const lo = look === 'photo' ? 0 : at(0.02);
    const hi = look === 'photo' ? 255 : Math.max(lo + 16, at(0.9));
    const k = 1 + contrast / 100;
    for (let i = 0; i < lum.length; i++) {
      const o = i * 4;
      if (look === 'photo') {
        for (let c = 0; c < 3; c++) od.data[o + c] = Math.max(0, Math.min(255, (od.data[o + c] - 128) * k + 128));
        continue;
      }
      let v = ((lum[i] - lo) / (hi - lo)) * 255;
      v = (v - 128) * k + 128;
      if (look === 'mono') v = v < 150 ? 0 : 255;
      v = Math.max(0, Math.min(255, v));
      od.data[o] = od.data[o + 1] = od.data[o + 2] = v;
    }
  }
  octx.putImageData(od, 0, 0);
  const t = ((turns % 4) + 4) % 4;
  if (!t) return out;
  const r = document.createElement('canvas');
  r.width = t % 2 ? h : w;
  r.height = t % 2 ? w : h;
  const rctx = r.getContext('2d')!;
  rctx.translate(r.width / 2, r.height / 2);
  rctx.rotate((t * Math.PI) / 2);
  rctx.drawImage(out, -w / 2, -h / 2);
  return r;
}

/** The page's corners found in the photo (the bright paper against what is round it), or null to start from the edges. */
function findPage(img: HTMLImageElement): Quad | null {
  const k = 240 / Math.max(img.naturalWidth, img.naturalHeight, 1);
  const w = Math.max(8, Math.round(img.naturalWidth * k));
  const h = Math.max(8, Math.round(img.naturalHeight * k));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const lum = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  return findPageCorners(lum, w, h);
}

const toJpeg = (c: HTMLCanvasElement, quality = 0.86): Promise<Uint8Array> =>
  new Promise((resolve, reject) => c.toBlob((b) => (b ? void b.arrayBuffer().then((a) => resolve(new Uint8Array(a))) : reject(new Error('The page couldn’t be made.'))), 'image/jpeg', quality));

export function ScanPage() {
  const [waiting, setWaiting] = useState<WaitingScan[]>([]);
  const [source, setSource] = useState<Source | null>(null);
  const [quad, setQuad] = useState<Quad>(START);
  const [turns, setTurns] = useState(0);
  const [look, setLook] = useState<Look>('clean');
  const [contrast, setContrast] = useState(0);
  const [pages, setPages] = useState<{ jpg: Uint8Array; url: string; from?: string }[]>([]);
  const [name, setName] = useState('');
  const [folder, setFolder] = useState('');
  const [format, setFormat] = useState<'pdf' | 'jpg'>('pdf');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState('');
  const folders = useApp((s) => s.folders);
  const canEdit = useApp((s) => s.canEdit);
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<number | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  /** The scan filed last, and its words as they are read (3.1, row #6). */
  const [filed, setFiled] = useState<{ path: string; state: 'reading' | 'done' | 'none'; text: string } | null>(null);
  useEffect(() => {
    if (!filed || filed.state !== 'reading') return;
    const path = filed.path;
    const ask = () => void window.nv.scanner.words(path).then((w) => setFiled((f) => (f && f.path === path ? { path, ...w } : f)), () => undefined);
    const off = window.nv.scanner.onWords((info) => {
      if (info.path === path && info.state === 'done') ask();
    });
    ask();
    return off;
  }, [filed?.path, filed?.state]);
  const copyWords = () => {
    if (!filed?.text) return;
    void navigator.clipboard.writeText(filed.text).then(() => toast('The scan’s words are copied.'), () => toast('The words couldn’t be copied.'));
  };

  // Only a list is pages waiting (final2, 10 Dec 2026): anything else reads as none, never as a page that could not show.
  const loadWaiting = () => void window.nv.scanner.waiting().then((w) => setWaiting(Array.isArray(w) ? w : []), () => setWaiting([]));
  useEffect(() => {
    loadWaiting();
    return window.nv.scanner.onArrived(() => {
      loadWaiting();
      toast('A page arrived from your phone.');
    });
  }, []);

  const begin = (img: HTMLImageElement, nm: string, from?: string) => {
    setSource({ img, name: nm, from });
    setQuad(findPage(img) ?? START);
    setTurns(0);
    setContrast(0);
  };
  const openWaiting = async (s: WaitingScan) => {
    try {
      const bytes = await window.nv.scanner.read(s.id);
      begin(await loadImage(new Blob([bytes as BlobPart])), s.words || 'Page from your phone', s.id);
      if (s.words && !name) setName(s.words);
    } catch (err) {
      toast(plain(err, 'That page couldn’t be opened.'));
    }
  };

  // The result, redrawn a moment after the corners or the look settle.
  useEffect(() => {
    if (!source) return;
    const t = setTimeout(() => {
      const c = flatten(source.img, quad, turns, look, contrast, 900);
      setPreview(c.toDataURL('image/jpeg', 0.8));
    }, 120);
    return () => clearTimeout(t);
  }, [source, quad, turns, look, contrast]);

  // Measured on the photo itself, not the box round it, so a corner lands where it is shown.
  const point = (e: ReactPointerEvent) => {
    const r = (stage.current!.querySelector('img') ?? stage.current!).getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  // A corner let go past its neighbour: the corners are put back in page order, so each handle's name stays true.
  const endDrag = () => {
    if (drag.current === null) return;
    drag.current = null;
    setQuad((q) => orderCorners(q));
  };
  const nudge = (i: number, dx: number, dy: number) => setQuad((q) => q.map((p, k) => (k === i ? { x: Math.min(1, Math.max(0, p.x + dx)), y: Math.min(1, Math.max(0, p.y + dy)) } : p)) as Quad);

  const addPage = async () => {
    if (!source) return;
    const c = flatten(source.img, quad, turns, look, contrast);
    const jpg = await toJpeg(c);
    setPages((p) => [...p, { jpg, url: c.toDataURL('image/jpeg', 0.6), from: source.from }]);
    setSource(null);
    setPreview('');
    toast(`Page ${pages.length + 1} added. Add another, or file the scan.`);
  };

  const fileIt = async () => {
    let list = pages;
    if (source) {
      const c = flatten(source.img, quad, turns, look, contrast);
      list = [...pages, { jpg: await toJpeg(c), url: '', from: source.from }];
    }
    if (!list.length) return;
    setBusy(true);
    try {
      const r = await window.nv.scanner.file({ name, folder, format: list.length > 1 ? 'pdf' : format, pages: list.map((p) => p.jpg), from: list.map((p) => p.from).filter((x): x is string => !!x) });
      toast(r.words, { label: 'Open', run: () => A.openPath(r.path) });
      setFiled({ path: r.path, state: 'reading', text: '' });
      setPages([]);
      setSource(null);
      setPreview('');
      setName('');
      loadWaiting();
    } catch (err) {
      toast(plain(err, 'The scan wasn’t filed.'));
    } finally {
      setBusy(false);
    }
  };

  const places = useMemo(() => [...folders].filter((f) => !f.startsWith('.') && !/(^|\/)(private|locked)\b/i.test(f)).sort((a, b) => a.localeCompare(b)), [folders]);
  const count = pages.length + (source ? 1 : 0);

  return (
    <div className="nv-page-scroll">
      <div className="wd-page wd-scan-page">
        <PageHead
          className="rm31-head wd-head"
          icon="receipt"
          title="Scanner"
          stats={<RoomStats label="Scanner at a glance" items={[{ n: waiting.length, label: 'From your phone', tone: waiting.length ? 'due' : 'none' }, { n: pages.length, label: 'Pages ready', tone: 'ok' }]} />}
          lead="Square up a photo of a page, clean it, and file it as a PDF or a picture."
          actions={
            <>
              <input ref={fileInput} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { try { begin(await loadImage(f), f.name.replace(/\.[^.]+$/, '')); if (!name) setName(f.name.replace(/\.[^.]+$/, '')); } catch (err) { toast(plain(err, 'That picture couldn’t be opened.')); } } }} />
              <button type="button" className="btn" onClick={() => fileInput.current?.click()}>
                <Icon name="image" size={14} /> Open a picture…
              </button>
            </>
          }
        />
        <div className="wd-scan-body">
          <aside className="wd-scan-side card" aria-label="Pages">
            <div className="glabel">From your phone</div>
            {!waiting.length ? <p className="wd-side-empty">Choose Scan a page on the phone capture page (Settings › Capture) and it waits here.</p> : null}
            <ul className="wd-scan-wait">
              {waiting.map((s) => (
                <li key={s.id}>
                  <button type="button" className="wd-side-row" aria-pressed={source?.from === s.id} onClick={() => void openWaiting(s)}>
                    <Icon name="image" size={14} />
                    <span className="wd-side-t">{s.words || 'Page'}</span>
                    <span className="wd-chip-n wd-nowrap">{new Date(s.at).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}</span>
                  </button>
                  <button type="button" className="wd-icon-btn" aria-label="Throw this page away" title="Throw away" onClick={() => void window.nv.scanner.drop(s.id).then(loadWaiting)}>
                    <Icon name="trash" size={12} />
                  </button>
                </li>
              ))}
            </ul>
            {filed ? (
              <div className="wd-scan-filed" role="status">
                <div className="glabel">Filed last</div>
                <button type="button" className="wd-side-row" onClick={() => A.openPath(filed.path)} title="Open it">
                  <Icon name="file" size={14} />
                  <span className="wd-side-t">{filed.path.split('/').pop()}</span>
                </button>
                <p className="wd-scan-words">
                  {filed.state === 'reading' ? 'Reading the words on this PC…' : filed.state === 'done' ? `${plural(filed.text.split('\n').filter((l) => l.trim()).length, 'line')} of words found. Search finds the scan by them.` : 'No words were found on the page.'}
                </p>
                {filed.state === 'done' && filed.text ? (
                  <button type="button" className="btn" onClick={copyWords}>
                    <Icon name="copy" size={14} /> Copy the text
                  </button>
                ) : null}
              </div>
            ) : null}
            <div className="glabel">In this scan</div>
            {!pages.length ? <p className="wd-side-empty">No pages yet.</p> : null}
            <ol className="wd-scan-pages">
              {pages.map((p, i) => (
                <li key={i}>
                  {p.url ? <img src={p.url} alt={`Page ${i + 1}`} /> : null}
                  <span>Page {i + 1}</span>
                  <button type="button" className="wd-icon-btn" aria-label={`Take out page ${i + 1}`} onClick={() => setPages((l) => l.filter((_, k) => k !== i))}>
                    <Icon name="close" size={11} />
                  </button>
                </li>
              ))}
            </ol>
          </aside>
          <section className="wd-scan-work card" aria-label="Square up the page">
            {!source ? (
              <PageEmpty icon="receipt" title={pages.length ? 'Add another page, or file the scan' : 'Open a page to scan'} line="Open a picture from this PC, or pick a page sent from your phone." action={{ label: 'Open a picture…', run: () => fileInput.current?.click() }} />
            ) : (
              <>
                <div className="wd-scan-tools">
                  <span className="wd-scan-hint">The corners were found for you. Drag any that are off.</span>
                  <div className="wd-seg" role="group" aria-label="Look">
                    {LOOKS.map((l) => (
                      <button key={l.id} type="button" aria-pressed={look === l.id} onClick={() => setLook(l.id)}>{l.label}</button>
                    ))}
                  </div>
                  <label className="wd-scan-slider">
                    Contrast
                    <input type="range" min={-50} max={80} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} />
                  </label>
                  <button type="button" className="wd-icon-btn" aria-label="Turn left" title="Turn left" onClick={() => setTurns((t) => t - 1)}><Icon name="undo" size={14} /></button>
                  <button type="button" className="wd-icon-btn" aria-label="Turn right" title="Turn right" onClick={() => setTurns((t) => t + 1)}><Icon name="refresh" size={14} /></button>
                  <button type="button" className="btn quiet" onClick={() => setQuad(findPage(source.img) ?? START)}>Find the page</button>
                  <button type="button" className="btn quiet" onClick={() => setQuad(START)}>Whole photo</button>
                </div>
                <div className="wd-scan-split">
                  <div className="wd-scan-stage" ref={stage} onPointerMove={(e) => { if (drag.current !== null) { const p = point(e); setQuad((q) => q.map((c, k) => (k === drag.current ? p : c)) as Quad); } }} onPointerUp={endDrag} onPointerLeave={endDrag}>
                    <img src={source.img.src} alt="The photo" draggable={false} />
                    <svg className="wd-scan-quad" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                      <polygon points={quad.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')} />
                    </svg>
                    {quad.map((p, i) => (
                      <button
                        key={i}
                        type="button"
                        className="wd-scan-handle"
                        style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
                        aria-label={`Corner, ${CORNER_WORDS[i]}. Arrow keys move it.`}
                        onPointerDown={(e) => { drag.current = i; (e.currentTarget.parentElement as HTMLElement).setPointerCapture?.(e.pointerId); }}
                        onKeyDown={(e) => {
                          const s = e.shiftKey ? 0.02 : 0.005;
                          const d = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key];
                          if (d) { e.preventDefault(); nudge(i, d[0], d[1]); }
                        }}
                      />
                    ))}
                  </div>
                  <figure className="wd-scan-result">
                    {preview ? <img src={preview} alt="How the page will look" /> : null}
                    <figcaption>How it will be filed</figcaption>
                  </figure>
                </div>
              </>
            )}
            <footer className="wd-scan-foot">
              <label className="wd-field">
                <span>Name</span>
                <input type="text" value={name} placeholder="Scan and today’s date" onChange={(e) => setName(e.target.value)} />
              </label>
              <label className="wd-field">
                <span>File into</span>
                <select value={folder} onChange={(e) => setFolder(e.target.value)}>
                  <option value="">Top of the vault</option>
                  {places.map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </label>
              <div className="wd-seg" role="group" aria-label="File as">
                <button type="button" aria-pressed={format === 'pdf' || count > 1} onClick={() => setFormat('pdf')}>PDF</button>
                <button type="button" aria-pressed={format === 'jpg' && count <= 1} disabled={count > 1} onClick={() => setFormat('jpg')}>Picture</button>
              </div>
              <span className="wd-grow" />
              <button type="button" className="btn" disabled={!source} onClick={() => void addPage()}>
                <Icon name="plus" size={14} /> Add page
              </button>
              <button type="button" className="btn primary" disabled={busy || !count || !canEdit} onClick={() => void fileIt()}>
                {busy ? 'Filing…' : count > 1 ? `File ${count} pages` : 'File it'}
              </button>
            </footer>
            <p className="wd-scan-note">Once filed, the words on the page are read on this PC, so search finds the scan by them.</p>
          </section>
        </div>
      </div>
    </div>
  );
}
