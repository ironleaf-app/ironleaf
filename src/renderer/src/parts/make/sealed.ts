// A block running in its sealed frame (shared/block-frame.ts). One of these holds the frame, hears it, and lets it change
// its own lines. Only a few are alive at once: the rest are pictures of themselves until they come near the page being
// read, and one that spins, floods the window or tries to leave is stopped and says so.

import { BLOCK_HOST, readFromBlock, speaksSlowly, stillPage, type BlockChange, type BlockLine, type BlockLook, type ToBlock } from '../../../../shared/block-frame';
import type { BlockCode } from '../../../../shared/block-note';
import { onWorn } from '../../lib/wear';

export interface SealedHost {
  name: string;
  code: BlockCode;
  lines: BlockLine[];
  canEdit: boolean;
  /** It came with Ironleaf: those share one process, anybody else's has its own. */
  ready: boolean;
  /** It is in a private note: what it looked like isn't held once it has gone. */
  secret?: boolean;
  change(changes: BlockChange[]): void;
  /** It has a new height. */
  grew?(): void;
  /** Escape was pressed in it. */
  out?(): void;
  /** Something in its code went wrong, and on which line of it. */
  wrong?(words: string, line: number): void;
  /** It started, so what was wrong before isn't any more. */
  started?(): void;
}

/** How many run at once, and how long one that went out of sight is left running. */
const ALIVE = 12;
const LINGER = 20_000;
/** Seconds without an answer before it counts as stuck. */
const PATIENCE = 5;

const TOKENS = [
  ...['sheet', 'sheet-2', 'sheet-3', 'rule', 'rule-2', 'ink', 'ink-2', 'ink-3', 'ink-4', 'leaf', 'leaf-2', 'on-leaf', 'wash', 'wash-2', 'red', 'red-wash', 'amber'],
  ...['hi', 'hi-green', 'hi-blue', 'hi-pink', 'hi-purple', 'hi-orange', 'hi-grey', 'tx-grey', 'tx-red', 'tx-orange', 'tx-green', 'tx-blue', 'tx-purple', 'tx-pink'],
  ...['head', 'prose', 'fact', 'mono', 'r-s', 'r', 'r-l', 'fast', 'slow', 'settle', 'spring'],
  ...Array.from({ length: 8 }, (_, i) => `f-${i}`),
  ...Array.from({ length: 8 }, (_, i) => `s-${i}`),
].map((t) => `--${t}`);

/** The rules for the letters worn now, at the address a sealed frame may read them from. */
function fontRules(families: string): string {
  const out: string[] = [];
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    const base = sheet.href ?? document.baseURI;
    if (!base.startsWith('file:///')) continue;
    for (const r of rules) {
      if (!(r instanceof CSSFontFaceRule)) continue;
      const family = r.style.getPropertyValue('font-family').replace(/["']/g, '');
      if (families.includes(family)) out.push(r.cssText.replace(/url\("([^"]+)"\)/g, (_all, u: string) => `url("nv-frame://local/${new URL(u, base).href.slice('file:///'.length)}")`));
    }
  }
  return out.join('\n');
}

let worn: BlockLook | null = null;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** What the page it is on is wearing, as a block is told it: the window's look, unless the page is on a paper of its own. */
export function lookNow(at?: Element): BlockLook {
  const page = at?.closest<HTMLElement>('.d-sheet[data-paper]');
  if (!page && worn) return worn;
  const css = getComputedStyle(page ?? document.documentElement);
  const tokens = Object.fromEntries(TOKENS.map((t) => [t, css.getPropertyValue(t).trim()]));
  const now = { dark: document.documentElement.dataset.theme === 'dark', calm: calm.matches, tokens, fonts: fontRules(tokens['--head'] + tokens['--prose'] + tokens['--fact'] + tokens['--mono']) };
  if (!page) worn = now;
  return now;
}

/** How each last looked and how tall it was, so one that is drawn again (scrolled away and back, or its note read) is there
 *  at once and nothing under it moves. */
const pictures = new Map<string, { html: string; height: number }>();
const KEPT = 40;

const all = new Set<Sealed>();
const bySource = new Map<MessageEventSource, Sealed>();
let watching: (() => void) | null = null;

const near = new IntersectionObserver(
  (seen) => {
    for (const e of seen) [...all].find((s) => s.dom === e.target)?.sees(e.isIntersecting);
  },
  { rootMargin: '400px 0px' },
);

function watch(): void {
  if (watching) return;
  const hear = (e: MessageEvent) => e.source && bySource.get(e.source)?.hear(e.data);
  const dress = () => {
    worn = null;
    for (const s of all) s.dress();
  };
  const beat = window.setInterval(() => {
    if (!document.hidden) for (const s of all) s.beat();
  }, 1000);
  window.addEventListener('message', hear);
  calm.addEventListener('change', dress);
  const unworn = onWorn(dress);
  watching = () => {
    window.removeEventListener('message', hear);
    calm.removeEventListener('change', dress);
    window.clearInterval(beat);
    unworn();
    watching = null;
  };
}

type State = 'still' | 'starting' | 'alive' | 'stopped';

export class Sealed {
  readonly dom = document.createElement('div');
  private frame: HTMLIFrameElement | null = null;
  private picture: HTMLIFrameElement | null = null;
  private state: State = 'still';
  private isNear = false;
  private lastNear = 0;
  private linger = 0;
  private slowly = speaksSlowly();
  /** Changes heard from this frame: a line sent back says how many it knows of, so what is being typed isn't undone. */
  private sets = 0;
  private asked = 0;
  private answered = 0;
  private loads = 0;
  private height = 0;
  private resting = false;
  private due = 0;

  constructor(private host: SealedHost) {
    this.dom.className = 'x-make-sealed';
    const was = pictures.get(this.key());
    if (was) (this.size(was.height), this.draw(was.html));
    all.add(this);
    watch();
    near.observe(this.dom);
  }

  /** Its lines have changed, by whoever. */
  lines(lines: BlockLine[]): void {
    this.host.lines = lines;
    if (this.state !== 'alive') return;
    this.tell({ nv: 'lines', lines, sets: this.sets });
    this.pictureSoon();
  }
  /** Other code in the same place: it starts again. */
  code(code: BlockCode): void {
    this.host.code = code;
    this.end();
    this.state = 'still';
    if (this.isNear) this.start();
  }
  /** The keys go into it. */
  focus(): void {
    this.frame?.focus();
  }
  gone(): void {
    near.unobserve(this.dom);
    window.clearTimeout(this.linger);
    window.clearTimeout(this.due);
    this.end();
    all.delete(this);
    if (!all.size) watching?.();
  }

  sees(now: boolean): void {
    this.isNear = now;
    window.clearTimeout(this.linger);
    if (now) {
      this.lastNear = Date.now();
      if (this.state === 'still') this.start();
    } else this.linger = window.setTimeout(() => this.rest(), LINGER);
  }
  dress(): void {
    if (this.state === 'alive') this.tell({ nv: 'look', look: lookNow(this.dom) });
    else if (this.state === 'still') this.picture?.remove();
  }
  beat(): void {
    if (this.state !== 'alive' && this.state !== 'starting') return;
    if (this.asked - this.answered >= PATIENCE * (this.state === 'starting' ? 3 : 1)) return this.stop('This block stopped answering.');
    this.tell({ nv: 'beat', n: ++this.asked });
  }

  hear(data: unknown): void {
    if (this.state !== 'alive' && this.state !== 'starting') return;
    if (!this.slowly(performance.now())) return this.stop('This block was asking for too much, so it was stopped.');
    const m = readFromBlock(data);
    if (!m) {
      // A change that can't be made still counts as heard, and the block is told how its lines really stand.
      if ((data as { nv?: unknown } | null)?.nv === 'set') (this.sets++, this.lines(this.host.lines));
      return;
    }
    if (m.nv === 'ready') this.tell({ nv: 'start', ...this.host.code, lines: this.host.lines, look: lookNow(this.dom), locale: navigator.language || 'en-AU', canEdit: this.host.canEdit });
    else if (m.nv === 'started') {
      this.state = 'alive';
      this.answered = this.asked;
      this.pictureSoon();
      this.host.started?.();
    } else if (m.nv === 'drawn') {
      this.frame!.dataset.on = '';
      window.setTimeout(() => this.state === 'alive' && this.picture?.remove(), 200);
    } else if (m.nv === 'beat') this.answered = Math.min(m.n, this.asked);
    else if (m.nv === 'size') this.size(m.height);
    else if (m.nv === 'wrong') this.host.wrong?.(m.words, m.line);
    else if (m.nv === 'out') this.host.out?.();
    else if (m.nv === 'still') this.pictured(m.html);
    else if (m.nv === 'set' && this.host.canEdit) {
      this.sets++;
      this.host.change(m.changes);
    }
  }

  private tell(m: ToBlock): void {
    this.frame?.contentWindow?.postMessage(m, '*');
  }
  private size(height: number): void {
    if (height === this.height) return;
    this.height = height;
    this.dom.style.height = `${height}px`;
    this.host.grew?.();
  }

  private start(): void {
    const alive = [...all].filter((s) => s.state === 'alive' || s.state === 'starting');
    if (alive.length >= ALIVE) {
      const away = alive.filter((s) => !s.isNear).sort((a, b) => a.lastNear - b.lastNear)[0];
      if (!away) return this.waits();
      away.rest();
    }
    this.state = 'starting';
    this.slowly = speaksSlowly();
    [this.sets, this.asked, this.answered, this.loads] = [0, 0, 0, 0];
    this.dom.querySelector('.x-make-stopped')?.remove();
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('allow', '');
    frame.setAttribute('scrolling', 'no');
    frame.referrerPolicy = 'no-referrer';
    frame.title = this.host.name;
    frame.src = `nv-frame://${BLOCK_HOST}${this.host.ready ? 'ready' : crypto.randomUUID().slice(0, 13)}/`;
    // It is given one page. A second is the block trying to go somewhere.
    frame.addEventListener('load', () => ++this.loads > 1 && this.stop('This block tried to leave its box, so it was stopped.'));
    this.frame = frame;
    this.dom.append(frame);
    bySource.set(frame.contentWindow!, this);
  }
  private end(): void {
    if (this.frame?.contentWindow) bySource.delete(this.frame.contentWindow);
    this.frame?.remove();
    this.frame = null;
  }
  /** Out of sight: a last picture of it is asked for, and it is put away. */
  private rest(): void {
    if (this.state === 'starting') (this.end(), (this.state = 'still'));
    if (this.state !== 'alive' || this.isNear) return;
    this.resting = true;
    this.tell({ nv: 'still' });
  }
  private key(): string {
    return JSON.stringify([this.host.name, this.host.code.js.length, this.host.code.css.length, this.host.lines, this.host.canEdit]);
  }
  private pictureSoon(): void {
    window.clearTimeout(this.due);
    this.due = window.setTimeout(() => this.state === 'alive' && this.tell({ nv: 'still' }), 700);
  }
  private pictured(html: string): void {
    if (!this.host.secret) {
      const key = this.key();
      pictures.delete(key);
      pictures.set(key, { html, height: this.height });
      if (pictures.size > KEPT) pictures.delete(pictures.keys().next().value!);
    }
    if (this.resting && !this.isNear) {
      this.end();
      this.state = 'still';
      this.draw(html);
    }
    this.resting = false;
  }
  /** What it looked like, in a frame that runs nothing. */
  private draw(html: string): void {
    this.picture?.remove();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script, link, meta, base, iframe, frame, object, embed, form').forEach((el) => el.remove());
    const picture = document.createElement('iframe');
    picture.setAttribute('sandbox', '');
    picture.setAttribute('scrolling', 'no');
    picture.tabIndex = -1;
    picture.title = this.host.name;
    picture.srcdoc = stillPage(doc.head.innerHTML + doc.body.innerHTML, lookNow(this.dom));
    picture.dataset.on = '';
    this.picture = picture;
    this.dom.prepend(picture);
  }
  /** Too many in sight at once: this one says it is waiting, and starts when it is pressed. */
  private waits(): void {
    this.says('A few blocks are running already.', 'Start this one');
  }
  private stop(words: string): void {
    this.end();
    this.state = 'stopped';
    this.picture?.remove();
    this.says(words, 'Try again');
  }
  private says(words: string, button: string): void {
    this.dom.querySelector('.x-make-stopped')?.remove();
    const p = document.createElement('p');
    p.className = 'x-make-stopped';
    p.setAttribute('role', 'status');
    const again = document.createElement('button');
    again.type = 'button';
    again.className = 'd-btn';
    again.textContent = button;
    again.addEventListener('click', () => {
      // One pressed for is wanted more than the one that has been in sight the longest.
      const oldest = [...all].filter((s) => s !== this && s.state === 'alive').sort((a, b) => a.lastNear - b.lastNear)[0];
      if ([...all].filter((s) => s.state === 'alive').length >= ALIVE && oldest) (oldest.end(), (oldest.state = 'still'), oldest.waits());
      this.start();
    });
    p.append(words, again);
    this.dom.style.height = '';
    this.height = 0;
    this.dom.append(p);
    this.host.grew?.();
  }
}
