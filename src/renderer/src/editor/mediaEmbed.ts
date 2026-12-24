// Media players in notes (3.1 wave A, #21): a video or audio link alone on its line gets a player under it, in Live
// Preview and in Reading. A video site's player loads only when the person presses play (nothing is fetched before).
// A time stamp written as [12:34] reads as a small chip that jumps the nearest player above it there, and
// "Insert the player's time stamp" (Ctrl+Alt+T) writes the playing time at the cursor. src/shared/media-embed.ts has
// the rules for what counts.

import { StateField, type EditorState, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { formatStamp, lineLink, mediaLabel, mediaOf, playerUrl, STAMP, stampSeconds, type Media } from '../../../shared/media-embed';
import { fileUrl, resolveFile } from '../lib/resolve';
import { inRoom } from './room';
import { toast } from '../state/store';

const FILE_MEDIA = /\.(mp3|m4a|wav|ogg|oga|flac|aac|opus|mp4|webm|mov|m4v|ogv)$/i;

/** The media a line's link plays: a web address, or a sound or video file in the notes folder. */
export function mediaForLink(link: string, from?: string): Media | null {
  const web = mediaOf(link);
  if (web) return web;
  const raw = link.replace(/^<|>$/g, '');
  // A stray % (a file called "50% off.mp3") isn't an escape: the name is read as written (3.1 review, 9 Dec 2026).
  let target = raw;
  try {
    target = decodeURI(raw);
  } catch {
    target = raw;
  }
  if (!FILE_MEDIA.test(target) || /^[a-z]+:/i.test(target)) return null;
  const rel = resolveFile(target, from);
  if (!rel) return null;
  const url = fileUrl(rel);
  return { kind: /\.(mp4|webm|mov|m4v|ogv)$/i.test(target) ? 'video' : 'audio', url };
}

/** What each player can do: say its time, and go to a time. */
interface Player {
  time(): number;
  seek(seconds: number): void;
}
const players = new WeakMap<HTMLElement, Player>();
/** Video sites' players by their frame, with the time they last said (held weakly: a closed note lets them go). */
const frames = new WeakMap<Window, { el: HTMLIFrameElement; kind: 'youtube' | 'vimeo'; time: number }>();

let listening = false;
function listen(): void {
  if (listening) return;
  listening = true;
  window.addEventListener('message', (e) => {
    const f = e.source ? frames.get(e.source as Window) : undefined;
    if (!f) return;
    let data: unknown = e.data;
    if (typeof data === 'string') {
      try {
        data = JSON.parse(data);
      } catch {
        return;
      }
    }
    const d = data as { event?: string; info?: { currentTime?: number }; data?: { seconds?: number } };
    if (f.kind === 'youtube' && typeof d.info?.currentTime === 'number') f.time = d.info.currentTime;
    if (f.kind === 'vimeo' && d.event === 'timeupdate' && typeof d.data?.seconds === 'number') f.time = d.data.seconds;
    if (f.kind === 'vimeo' && d.event === 'ready') f.el.contentWindow?.postMessage(JSON.stringify({ method: 'addEventListener', value: 'timeupdate' }), '*');
  });
}

function icon(kind: 'play' | 'audio'): string {
  return kind === 'play'
    ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>'
    : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>';
}

/** Draws a player for one link into a new element (used by the editor and by Reading). */
export function drawPlayer(m: Media): HTMLElement {
  listen();
  const box = document.createElement('div');
  box.className = `nv-media nv-media-${m.kind}`;
  box.setAttribute('contenteditable', 'false');
  if (m.kind === 'audio' || m.kind === 'video') {
    const el = document.createElement(m.kind);
    el.controls = true;
    el.preload = 'metadata';
    el.src = m.url;
    el.className = 'nv-media-el';
    box.appendChild(el);
    players.set(box, {
      time: () => el.currentTime,
      seek: (s) => {
        el.currentTime = s;
        void el.play().catch(() => {});
      },
    });
    return box;
  }
  let frame: HTMLIFrameElement | null = null;
  const load = (start?: number) => {
    if (frame) return frame;
    box.textContent = '';
    frame = document.createElement('iframe');
    frame.className = 'nv-media-frame';
    frame.src = playerUrl(m, start, location.origin.startsWith('http') ? location.origin : '');
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.title = mediaLabel(m);
    frame.addEventListener('load', () => {
      const win = frame!.contentWindow;
      if (!win) return;
      frames.set(win, { el: frame!, kind: m.kind as 'youtube' | 'vimeo', time: start ?? m.start ?? 0 });
      if (m.kind === 'youtube') win.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*');
      else win.postMessage(JSON.stringify({ method: 'addEventListener', value: 'timeupdate' }), '*');
    });
    box.appendChild(frame);
    box.classList.add('is-loaded');
    return frame;
  };
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'nv-media-card';
  card.setAttribute('aria-label', `Play the ${mediaLabel(m).toLowerCase()}`);
  let host = '';
  try {
    host = new URL(m.url).hostname.replace(/^www\./, '');
  } catch {
    host = '';
  }
  card.innerHTML = `<span class="nv-media-play">${icon('play')}</span><span class="nv-media-words"><span class="nv-media-title"></span><span class="nv-media-note">Loads from ${host || 'the web'} when you press play</span></span>`;
  (card.querySelector('.nv-media-title') as HTMLElement).textContent = `${mediaLabel(m)}${m.start ? ` from ${formatStamp(m.start)}` : ''}`;
  card.addEventListener('mousedown', (e) => e.preventDefault());
  card.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    load();
  });
  box.appendChild(card);
  const timeOf = () => {
    const win = frame?.contentWindow;
    return (win && frames.get(win)?.time) ?? 0;
  };
  players.set(box, {
    time: timeOf,
    seek: (s) => {
      if (!frame) {
        load(s);
        return;
      }
      const win = frame.contentWindow;
      if (!win) return;
      if (m.kind === 'youtube') {
        win.postMessage(JSON.stringify({ event: 'command', func: 'seekTo', args: [s, true] }), '*');
        win.postMessage(JSON.stringify({ event: 'command', func: 'playVideo', args: [] }), '*');
      } else {
        win.postMessage(JSON.stringify({ method: 'setCurrentTime', value: s }), '*');
        win.postMessage(JSON.stringify({ method: 'play' }), '*');
      }
      const f = frames.get(win);
      if (f) f.time = s;
    },
  });
  return box;
}

class PlayerWidget extends WidgetType {
  constructor(
    readonly media: Media,
    readonly line: number,
  ) {
    super();
  }
  eq(other: PlayerWidget) {
    return other.media.url === this.media.url;
  }
  updateDOM(dom: HTMLElement) {
    (dom.firstElementChild as HTMLElement).dataset.line = String(this.line);
    return true;
  }
  toDOM() {
    const el = drawPlayer(this.media);
    el.dataset.line = String(this.line);
    return inRoom(el);
  }
  ignoreEvent() {
    return true;
  }
  get estimatedHeight() {
    return this.media.kind === 'audio' ? 64 : 360;
  }
}

class StampWidget extends WidgetType {
  constructor(readonly stamp: string) {
    super();
  }
  eq(other: StampWidget) {
    return other.stamp === this.stamp;
  }
  toDOM() {
    const b = document.createElement('span');
    b.className = 'nv-stamp';
    b.setAttribute('role', 'button');
    b.dataset.stamp = this.stamp;
    b.title = `Play from ${this.stamp}`;
    b.innerHTML = '<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>';
    const t = document.createElement('span');
    t.textContent = this.stamp;
    b.appendChild(t);
    return b;
  }
  ignoreEvent() {
    return false;
  }
}

const isLive = (state: EditorState) => state.facet(EditorView.editorAttributes).some((a) => typeof a === 'object' && typeof (a as { class?: unknown }).class === 'string' && (a as { class: string }).class.includes('cm-nv-live'));

function playersFor(state: EditorState, path: string): DecorationSet {
  const out: Range<Decoration>[] = [];
  let inFence = false;
  for (let n = 1; n <= state.doc.lines; n++) {
    const line = state.doc.line(n);
    if (/^\s*(```|~~~)/.test(line.text)) inFence = !inFence;
    if (inFence || line.text.length > 600) continue;
    const link = lineLink(line.text);
    if (!link) continue;
    const media = mediaForLink(link, path);
    if (media) out.push(Decoration.widget({ widget: new PlayerWidget(media, n - 1), block: true, side: 1 }).range(line.to));
  }
  return Decoration.set(out, true);
}

/** The players under media links, and the time stamps as chips (Live Preview only; Source shows the words). */
export function mediaEmbeds(path: string): Extension {
  const field = StateField.define<DecorationSet>({
    create: (state) => (isLive(state) ? playersFor(state, path) : Decoration.none),
    update: (value, tr) => (tr.docChanged || tr.reconfigured ? (isLive(tr.state) ? playersFor(tr.state, path) : Decoration.none) : value),
    provide: (f) => EditorView.decorations.from(f),
  });
  const stamps = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = this.build(view);
      }
      update(u: ViewUpdate) {
        if (u.docChanged || u.viewportChanged || u.selectionSet) this.decorations = this.build(u.view);
      }
      build(view: EditorView): DecorationSet {
        if (!isLive(view.state)) return Decoration.none;
        const out: Range<Decoration>[] = [];
        const sel = view.state.selection.main;
        for (const { from, to } of view.visibleRanges) {
          const text = view.state.sliceDoc(from, to);
          for (const m of text.matchAll(STAMP)) {
            const a = from + m.index!;
            const b = a + m[0].length;
            if (stampSeconds(m[1]) === null || (sel.from <= b && sel.to >= a)) continue;
            out.push(Decoration.replace({ widget: new StampWidget(m[1]) }).range(a, b));
          }
        }
        return Decoration.set(out, true);
      }
    },
    { decorations: (v) => v.decorations },
  );
  return [
    field,
    stamps,
    EditorView.domEventHandlers({
      mousedown(event, view) {
        const chip = (event.target as HTMLElement).closest('.nv-stamp') as HTMLElement | null;
        if (!chip) return false;
        event.preventDefault();
        const seconds = stampSeconds(chip.dataset.stamp ?? '');
        if (seconds !== null) seekNearest(view.dom, chip, seconds);
        return true;
      },
    }),
  ];
}

/** The players in a page in order, and the one nearest above an element (else the first). */
function nearestPlayer(root: HTMLElement, at: Element): HTMLElement | null {
  const all = [...root.querySelectorAll<HTMLElement>('.nv-media')];
  let best: HTMLElement | null = null;
  for (const p of all) if (p.compareDocumentPosition(at) & Node.DOCUMENT_POSITION_FOLLOWING) best = p;
  return best ?? all[0] ?? null;
}

export function seekNearest(root: HTMLElement, at: Element, seconds: number): void {
  const p = nearestPlayer(root, at);
  const player = p && players.get(p);
  if (!player) {
    toast('Add a video or audio link above this time stamp to play it.');
    return;
  }
  player.seek(seconds);
}

/** Writes the playing time of the nearest player above the cursor, as a time stamp. */
export function insertTimestamp(view: EditorView): void {
  const head = view.state.selection.main.head;
  const dom = view.domAtPos(head).node;
  const at = dom.nodeType === Node.ELEMENT_NODE ? (dom as Element) : dom.parentElement;
  const p = at ? nearestPlayer(view.dom, at) : null;
  const player = p && players.get(p);
  if (!player) {
    toast('Put a video or audio link on its own line above, then play it.');
    return;
  }
  // A space before it when it would otherwise run on from a word or a full stop.
  const before = head > 0 && !/\s/.test(view.state.sliceDoc(head - 1, head)) ? ' ' : '';
  const stamp = `${before}[${formatStamp(player.time())}] `;
  view.dispatch({ changes: { from: head, insert: stamp }, selection: { anchor: head + stamp.length }, userEvent: 'input' });
}

/** Reading: media links on a line of their own get a player under that line, and time stamps become chips. */
export function hydrateMedia(root: HTMLElement, from?: string): void {
  // What sits beside a node once blank text is set aside.
  const beside = (n: Node, dir: 'previousSibling' | 'nextSibling'): Node | null => {
    let s = n[dir];
    while (s && s.nodeType === Node.TEXT_NODE && !(s as Text).data.trim()) s = s[dir];
    return s;
  };
  const lineEnd = (n: Node | null) => !n || n.nodeName === 'BR';
  root.querySelectorAll<HTMLAnchorElement>('p > a[href], p > a[data-href]').forEach((a) => {
    if (a.dataset.media || !lineEnd(beside(a, 'previousSibling'))) return;
    const next = beside(a, 'nextSibling');
    const startsLine = next?.nodeType === Node.TEXT_NODE && /^\s*\n/.test((a.nextSibling as Text | null)?.data ?? '');
    if (!lineEnd(next) && !startsLine) return;
    const media = mediaForLink(a.getAttribute('href') && a.getAttribute('href') !== '#' ? a.getAttribute('href')! : a.dataset.href ?? '', from);
    if (!media) return;
    a.dataset.media = '1';
    const player = drawPlayer(media);
    const p = a.parentElement!;
    // Alone in its paragraph: the player follows the paragraph. Otherwise it takes the place of the line break.
    if (!beside(a, 'nextSibling') && !beside(a, 'previousSibling')) p.after(player);
    else if (next?.nodeName === 'BR') (next as Element).replaceWith(player);
    else a.after(player);
  });
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const hits: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if ((n as Text).data.includes(':') && /\[(?:\d{1,2}:)?\d{1,2}:\d{2}\]/.test((n as Text).data) && !(n.parentElement?.closest('code, pre, a'))) hits.push(n as Text);
  }
  for (const node of hits) {
    const frag = document.createDocumentFragment();
    let last = 0;
    for (const m of node.data.matchAll(STAMP)) {
      if (stampSeconds(m[1]) === null) continue;
      frag.append(node.data.slice(last, m.index));
      const chip = new StampWidget(m[1]).toDOM();
      chip.addEventListener('click', (e) => {
        e.preventDefault();
        seekNearest(root, chip, stampSeconds(m[1])!);
      });
      frag.append(chip);
      last = m.index! + m[0].length;
    }
    frag.append(node.data.slice(last));
    node.replaceWith(frag);
  }
}
