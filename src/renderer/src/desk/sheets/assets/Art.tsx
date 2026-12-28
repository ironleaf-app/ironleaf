// A file as something to look at: a picture, a PDF's first page, or the short word for what it is.

import { type DragEvent, type RefObject, useEffect, useRef, useState } from 'react';
import { docType, isPicture, type AssetEntry, type AssetKind } from '../../../../../shared/assets';
import { fileUrl, isPdf, isVideo } from '../../../lib/resolve';
import { usePdfFirstPage } from '../../../lib/pdfThumb';
import { embedFor } from '../../../views/assets/insert';
import { useThumb } from '../../../views/assets/thumbs';
import { csvRows, viewerFor } from '../../../views/project/fileModel';

export const KINDS: readonly { id: AssetKind; many: string; one: string }[] = [
  { id: 'image', many: 'Pictures', one: 'Picture' },
  { id: 'logo', many: 'Logos', one: 'Logo' },
  { id: 'icon', many: 'Icons', one: 'Icon' },
  { id: 'document', many: 'Documents', one: 'Document' },
  { id: 'media', many: 'Sound and video', one: 'Sound or video' },
  { id: 'other', many: 'Everything else', one: 'Something else' },
];

export const bareName = (name: string): string => name.replace(/\.[^.]+$/, '');
/** Drawn to its edges like a print; a logo or a drawing sits whole inside its frame. */
const isPrint = (a: AssetEntry) => a.kind === 'image' && /\.(jpe?g|webp|avif|heic|heif|bmp|png)$/i.test(a.name);
const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** What a picture is laid on so it can always be seen: a logo made for dark, or drawn in white, on ink. */
export function groundOf(a: AssetEntry): 'ink' | 'paper' | undefined {
  if (a.role === 'onDark' || (a.kind === 'logo' && /(^|[^a-z])(dark|white|reversed?|negative|knockout)([^a-z]|$)/i.test(a.name))) return 'ink';
  if (isPrint(a) || !isPicture(a.name)) return undefined;
  return a.palette?.[0] && light(a.palette[0]) > 0.86 ? 'ink' : 'paper';
}

/** Whether it has come near enough to be seen. */
function useNear(ref: RefObject<Element | null>): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => e.isIntersecting && (setNear(true), watch.disconnect()), { rootMargin: '300px' });
    watch.observe(ref.current!);
    return () => watch.disconnect();
  }, [ref]);
  return near;
}

/** A film's own picture, a moment in. */
function Frame({ a }: { a: AssetEntry }) {
  const ref = useRef<HTMLVideoElement>(null);
  const near = useNear(ref);
  return <video ref={ref} src={near ? `${fileUrl(a.path)}#t=1` : undefined} muted preload="metadata" tabIndex={-1} aria-hidden="true" />;
}

/** Plain words or a list, small enough to read here. */
const hasWords = (a: AssetEntry) => a.size < 200_000 && ['text', 'csv'].includes(viewerFor(a.name.split('.').pop()!.toLowerCase()));
/** The top of it as it is written: a list as its first rows and columns. */
function Words({ a }: { a: AssetEntry }) {
  const ref = useRef<HTMLSpanElement>(null);
  const near = useNear(ref);
  const [text, setText] = useState<string>();
  useEffect(() => {
    if (!near) return;
    let live = true;
    void fetch(`${fileUrl(a.path)}?v=${Math.round(a.mtime)}`).then((r) => r.text()).then((t) => live && setText(t.slice(0, 4000)), () => undefined);
    return () => void (live = false);
  }, [near, a.path, a.mtime]);
  const rows = text && /\.[ct]sv$/i.test(a.name) ? csvRows(text, 24) : null;
  return (
    <span ref={ref} className="pl-words" aria-hidden="true">
      {rows ? <span>{rows.map((r, i) => <span key={i}>{r.slice(0, 3).map((c, k) => <span key={k}>{c}</span>)}</span>)}</span> : text}
    </span>
  );
}

/** `large`: on the wall, where there is room to show what is in it. */
export function Art({ a, large }: { a: AssetEntry; large?: boolean }) {
  const thumb = useThumb(a);
  const pdf = usePdfFirstPage(isPdf(a.name) ? { rel: a.path } : null, `${a.mtime}:${a.size}`);
  const src = isPdf(a.name) ? pdf.url : thumb?.url;
  return (
    <span ref={pdf.ref as React.Ref<HTMLSpanElement>} className="pl-art" data-ground={groundOf(a)} data-print={isPrint(a) || isPdf(a.name) || undefined}>
      {isVideo(a.name) ? <Frame a={a} /> : large && hasWords(a) ? <Words a={a} /> : src ? <img src={src} alt="" draggable={false} loading="lazy" decoding="async" /> : (thumb?.failed || !isPicture(a.name)) && <i>{docType(a.name).word}</i>}
    </span>
  );
}

/** Dragged into a note or onto a canvas, it is shown there, with its words for people who can't see it. */
export function dragAsset(e: DragEvent, a: AssetEntry): void {
  e.dataTransfer.setData('application/x-nv-paths', a.path);
  if (a.alt) e.dataTransfer.setData('application/x-nv-alt', a.alt);
  e.dataTransfer.setData('text/plain', embedFor(a));
  e.dataTransfer.effectAllowed = 'copyLink';
}
