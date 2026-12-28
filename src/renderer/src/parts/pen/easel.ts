// One page with its ink: draws it where the words are, brings the hand out with the pen and puts it away again, and
// answers the bar. The same for a page being written, read or shown on paper.

import { newGroupId, type InkGroup } from '../../../../shared/note-ink';
import { toast } from '../../state/store';
import { Board } from './board';
import { Hand } from './hand';
import { offerHear, recordingNow } from './hearing';
import type { Ink } from './ink';
import type { Page, Place } from './page';
import { drawingIs, onPen, penNow, setPen, type Drawing } from './pen';
import { play, type Playing } from './play';

export interface EaselHost {
  page: Page;
  ink: Ink;
  tab: string;
  /** The first when the page may be read, the second straight after, when it may be changed. */
  measure(read: () => void, write: () => void): void;
  /** Brings a drawing into view. */
  show(g: InkGroup): Promise<void>;
  /** The words get the keys back. */
  back(): void;
  canDraw(): boolean;
  /** The words chosen on the page. */
  chosen?(): Place | null;
  /** The note, for its recordings; none on a page that isn't one. */
  note?: { path: string; text(): string };
}

export class Easel implements Drawing {
  readonly board: Board;
  hand: Hand | null = null;
  private film: Playing | null = null;
  private off: (() => void)[] = [];
  private gone = false;
  /** A real pen is over the page. */
  private near = false;

  constructor(private host: EaselHost) {
    this.board = new Board(host.page, host.ink);
    this.off.push(host.ink.on(() => (this.refresh(), this.changed())), onPen(() => this.pen()));
    const over = (e: PointerEvent) => e.pointerType === 'pen' && this.penNear(true);
    host.page.scroller.addEventListener('pointerover', over);
    this.off.push(() => host.page.scroller.removeEventListener('pointerover', over), offerHear(this.board, () => (this.hand ? null : (host.note ?? null))));
    this.pen();
    this.refresh();
    this.changed();
  }

  /** The words, the ink or the size of the page changed: it is all put where it belongs, once, before the next picture. */
  refresh(): void {
    let next: ReturnType<Board['measure']> | null = null;
    this.host.measure(
      () => (next = this.gone ? null : this.board.measure()),
      () => {
        if (this.gone || !next) return;
        this.board.draw(next);
        this.hand?.fit();
        if (this.hand?.lasso.size) this.hand.lasso.show();
      },
    );
  }
  private telling = false;
  private changed(): void {
    if (this.telling) return;
    this.telling = true;
    queueMicrotask(() => {
      this.telling = false;
      if (!this.gone) drawingIs(this.host.tab, this);
    });
  }

  private pen(): void {
    const s = penNow();
    const out = s.out === this.host.tab && this.host.canDraw();
    if ((out || this.near) && !this.hand) {
      this.hand = new Hand({ board: this.board, redraw: () => this.board.now(), changed: () => this.changed(), heard: () => this.host.note && recordingNow(this.host.note.path), drew: () => penNow().out !== this.host.tab && setPen({ out: this.host.tab, penOnly: true }) });
      if (out && !s.penOnly) this.hand.over.focus({ preventScroll: true });
      window.addEventListener('keydown', this.keys, true);
    } else if (!out && !this.near && this.hand) {
      const had = this.hand.over.contains(document.activeElement) || document.activeElement === document.body;
      this.hand.destroy();
      this.hand = null;
      this.film?.stop();
      window.removeEventListener('keydown', this.keys, true);
      if (had) this.host.back();
    }
    if (!this.hand) return;
    this.hand.over.dataset.only = String((!out || s.penOnly) && !this.near);
    this.hand.over.dataset.tool = s.tool;
    if (s.tool !== 'lasso') this.hand.lasso.letGo();
  }
  /** A pen that comes near may draw at once; the mouse and fingers go on as they were. */
  private penNear(is: boolean): void {
    if (!this.host.canDraw() || (penNow().out === this.host.tab && !penNow().penOnly)) return;
    if (is && !this.near) {
      this.near = true;
      this.pen();
      this.hand?.watch(() => this.penNear(false));
    } else if (!is) {
      this.near = false;
      this.pen();
    }
  }

  private keys = (e: KeyboardEvent): void => {
    if (penNow().out !== this.host.tab || penNow().penOnly) return;
    const at = e.target as HTMLElement;
    const mine = at === document.body || this.host.page.scroller.contains(at) || !!at.closest?.('.x-pen-bar');
    if (!mine || at.closest?.('input, textarea, select, [role="menu"], [popover]') || (e.key === 'Enter' || e.key === ' ' || e.key === 'Tab')) return;
    if (this.film && e.key === 'Escape') this.film.stop();
    else if (!this.hand?.key(e)) {
      // Letters typed by habit don't go into the words under the drawing.
      if (this.host.page.scroller.contains(at) && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) e.preventDefault();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
  };

  undo(): void {
    this.hand?.lasso.letGo();
    this.host.ink.undo();
  }
  redo(): void {
    this.hand?.lasso.letGo();
    this.host.ink.redo();
  }
  play(): void {
    if (this.film) return this.film.stop();
    this.hand?.lasso.letGo();
    this.film = play(this.board, (g) => this.host.show(g), () => ((this.film = null), this.changed()));
    this.changed();
  }
  get canUndo(): boolean {
    return this.host.ink.canUndo;
  }
  get canRedo(): boolean {
    return this.host.ink.canRedo;
  }
  get playing(): boolean {
    return this.film !== null;
  }
  get any(): boolean {
    return this.host.ink.groups.length > 0;
  }
  get held(): number {
    return this.hand?.lasso.size ?? 0;
  }
  inkHeld(ink: string): void {
    this.hand?.lasso.inkIn(ink);
  }
  copyHeld(): void {
    this.hand?.lasso.copy();
  }
  rubHeld(): void {
    this.hand?.lasso.rub();
  }
  ringChosen(): void {
    const place = this.host.chosen?.();
    if (!place) return;
    const { tie, stand } = place;
    const wide = (stand.rows.reduce((n, r) => n + r.right - r.left, 0) * 100) / stand.em;
    const [nib] = penNow().pens;
    this.host.ink.change([], [{ id: newGroupId(), tie, wide, at: Date.now(), strokes: [{ tool: 'pen', ink: nib.ink, wide: nib.wide, at: 0, took: 700, mark: 'ring', dots: [[0, 0, 0.5], [wide, 0, 0.5]] }] }]);
  }
  get lost(): number {
    return this.host.ink.lost.length;
  }
  showLost(): void {
    const [first] = this.host.ink.lost;
    if (first) void this.host.show(first);
  }
  keepLost(): void {
    this.host.ink.settle(this.host.ink.lost);
  }
  rubLost(): void {
    const { ink } = this.host;
    const gone = ink.lost;
    ink.change(gone, []);
    toast(gone.length === 1 ? '1 drawing rubbed out.' : `${gone.length} drawings rubbed out.`, { label: 'Undo', run: () => void ink.undo() });
  }

  destroy(): void {
    this.gone = true;
    this.film?.stop();
    this.hand?.destroy();
    this.hand = null;
    drawingIs(this.host.tab, null);
    window.removeEventListener('keydown', this.keys, true);
    for (const fn of this.off) fn();
    this.board.destroy();
  }
}
