// One open canvas: its cards as the file has them, what is chosen, the tool in hand, and every change's way to the file
// (undo, changes made elsewhere, a damaged file). Nothing here draws; components pick what they show with `useCanvas`.

import { useEffect, useSyncExternalStore } from 'react';
import type { Project } from '../../../../../shared/project-file';
import type { ProjectView } from '../../../../../shared/types';
import { readBoardText, syncPortfolio, syncProject, type PortfolioEntry } from '../../../../../shared/project-canvas';
import { bounds, freeNear, type Guide, type Rect, type Side } from '../../../views/canvas/geometry';
import { HIGHLIGHT_COLOUR, HIGHLIGHT_SIZES, PEN_SIZES } from '../../../views/canvas/ink';
import type { ShapeKind } from '../../../views/canvas/whiteboard/model';
import { applyChange, type BoardOp } from '../../../views/canvas/whiteboard/ops';
import type { CopiedStyle } from '../../../views/canvas/whiteboard/smartOps';
import type { ExportScope } from '../../../views/canvas/whiteboard/export';
import { docs } from '../../../state/docs';
import { getState, showError, toast } from '../../../state/store';
import { kept, type Board, type CNode, type Point } from './look';
import { Viewer } from './view';

export type Tool = 'select' | 'hand' | 'write' | 'card' | 'shape' | 'line' | 'pen' | 'highlighter' | 'eraser' | 'frame' | 'comment';
export type Editing = 'text' | 'note' | 'bound';

export interface State {
  board: Board | null;
  byId: Map<string, CNode>;
  /** The file could not be read as a canvas: its bytes and why. Nothing is written until the person starts over. */
  damaged: { text: string; reason: string } | null;
  chosen: Set<string>;
  editing: { id: string; kind: Editing } | null;
  /** The group or line whose name is being typed. */
  naming: string | null;
  tool: Tool;
  shape: ShapeKind;
  /** The colour of a new card's paper ('' is plain). */
  paper: string;
  pen: { colour?: string; size: number };
  marker: { colour?: string; size: number };
  guides: Guide[];
  /** A box being drawn: to choose with, or a new shape or frame. */
  box: (Rect & { kind: 'choose' | 'shape' | 'frame' }) | null;
  linking: { from: string; side: Side; to: Point } | null;
  finding: { words: string; at: number } | null;
  /** The comment open (its id), or a new one about to be written there. */
  thread: string | { nodeId?: string; x: number; y: number } | null;
  resolved: boolean;
  presenting: number | null;
  slip: 'templates' | 'keys' | 'all' | { scope: ExportScope; frameId?: string } | null;
  timer: boolean;
  snap: boolean;
  map: boolean;
  style: CopiedStyle | null;
  sorting: boolean;
  dropping: boolean;
  /** The projects behind a bound canvas, as last read. */
  project: ProjectView | null;
  entries: PortfolioEntry[] | null;
  undo: number;
  redo: number;
}

export class Canvas {
  state: State = {
    board: null, byId: new Map(), damaged: null, chosen: new Set(), editing: null, naming: null, tool: 'select', shape: 'rounded', paper: '',
    pen: { size: PEN_SIZES[1] }, marker: { colour: HIGHLIGHT_COLOUR, size: HIGHLIGHT_SIZES[0] },
    guides: [], box: null, linking: null, finding: null, thread: null, resolved: false, presenting: null, slip: null, timer: false,
    snap: kept.get('nv.canvas.snap', true), map: kept.get('nv.canvas.map', false), style: null, sorting: false, dropping: false,
    project: null, entries: null, undo: 0, redo: 0,
  };
  readonly view = new Viewer();
  /** What the pointer is doing, so a pinch or another tool can call it off. */
  gesture: { cancel(): void } | null = null;
  /** Where the pointer is on the paper. */
  pointer: Point | null = null;
  /** Space is held: the paper moves from anywhere. */
  space = false;
  /** The board as it was before the words now being typed. */
  before: Board | null = null;
  /** Whose words comments and votes are. */
  me = 'You';
  /** Asks before a project with open tasks is marked done. */
  askDone: (project: string) => void = () => {};
  project: Project | undefined;
  private past: string[] = [];
  private ahead: string[] = [];
  private saved = '';
  private heard = new Set<() => void>();

  constructor(readonly path: string, private readonly tabId: string) {}

  subscribe = (fn: () => void) => {
    this.heard.add(fn);
    return () => void this.heard.delete(fn);
  };
  set(patch: Partial<State>) {
    this.state = { ...this.state, ...patch };
    this.heard.forEach((fn) => fn());
  }
  get board() {
    return this.state.board;
  }
  get canEdit() {
    return getState().canEdit && !this.state.damaged;
  }
  get name() {
    return this.path.split('/').pop()!.replace(/\.canvas$/i, '');
  }
  node = (id: string | undefined) => (id ? this.state.byId.get(id) : undefined);
  chosenNodes = () => (this.board?.nodes ?? []).filter((n) => this.state.chosen.has(n.id));
  choose(ids: Iterable<string>) {
    this.set({ chosen: new Set(ids) });
  }
  focus = () => this.view.surface?.focus({ preventScroll: true });

  // ── The file ──

  /** Opens the file and follows it; `card` is the one to look at first. */
  open(card?: string): () => void {
    let alive = true;
    let held = false;
    let off = () => {};
    docs.acquire(this.path).then((text) => {
      if (!alive) return docs.release(this.path);
      held = true;
      this.read(text);
      requestAnimationFrame(() => alive && this.look(card));
      off = docs.subscribe(this.path, (next, origin) => {
        if (origin !== `canvas:${this.tabId}` && next !== this.saved) this.read(next);
      });
    }).catch((e) => alive && showError(e));
    return () => {
      alive = false;
      this.gesture?.cancel();
      off();
      if (held) docs.release(this.path);
    };
  }
  private read(text: string) {
    this.saved = text;
    const r = readBoardText(text);
    this.set({ damaged: r.damaged ? { text, reason: r.reason } : null });
    this.show(r.board);
  }

  /** The first look at it. */
  private look(card?: string) {
    const nodes = this.board?.nodes ?? [];
    const { size } = this.view;
    const asked = nodes.find((n) => n.id === card);
    const doc = nodes.find((n) => n.neuralvault?.part === 'doc');
    const kind = this.board?.neuralvault?.kind;
    if (asked) this.lookAt(asked.id, false);
    else if (kind === 'doc' && doc) {
      // A document's canvas opens on the document and its sections, at a size their words can be read.
      const box = bounds(nodes.filter((n) => n.neuralvault?.part === 'doc' || n.neuralvault?.part === 'section'));
      const all = Math.min((size.width - 112) / box.width, (size.height - 144) / box.height, 1);
      const k = all >= 0.78 ? all : 0.78;
      this.view.set({ k, x: size.width / 2 - (doc.x + doc.width / 2) * k, y: 88 - box.y * k });
    } else if (kind === 'portfolio' && nodes.length) {
      // Every project opens where the work is: the Active column at full size.
      const active = nodes.find((n) => n.neuralvault?.part === 'column' && n.neuralvault.key === 'active');
      const box = bounds(active ? [active] : nodes);
      this.view.set({ k: 1, x: size.width / 2 - (box.x + box.width / 2), y: 96 - box.y });
    } else this.view.open(nodes);
    if (!document.activeElement?.closest('input, textarea, select, [contenteditable="true"], .cm-editor')) this.focus();
  }
  lookAt(id: string, eased = true) {
    const n = this.node(id);
    if (!n) return;
    this.choose([id]);
    this.view.fit([n], eased);
  }

  /** Keeps the damaged bytes in Earlier versions, then opens the canvas for writing. */
  async startOver() {
    try {
      await window.nv.canvas.keepDamaged(this.path);
      this.set({ damaged: null });
      toast('A copy of the damaged file is in Earlier versions.');
    } catch (e) {
      showError(e);
    }
  }

  // ── Changes ──

  /** Shown, not yet saved (something is still being dragged, drawn or typed). */
  show(board: Board) {
    this.set({ board, byId: new Map(board.nodes.map((n) => [n.id, n])) });
  }
  /** A bound canvas follows its projects as last read, so nothing written here can undo a change made to them. */
  inStep(b: Board): Board {
    const m = b.neuralvault;
    if (m?.kind === 'project' && this.project) return syncProject(b, this.project, m.project).board;
    if (m?.kind === 'portfolio' && this.state.entries) return syncPortfolio(b, this.state.entries).board;
    return b;
  }
  /** Every change goes through here: kept for Undo (unless `record` is false), shown, and saved. */
  commit(proposed: Board, record = true, from = this.board) {
    if (this.state.damaged) return;
    const next = this.inStep(proposed);
    if (record && from) {
      this.past = [...this.past.slice(-199), JSON.stringify(from)];
      this.ahead = [];
    }
    this.show(next);
    this.set({ undo: this.past.length, redo: this.ahead.length });
    this.saved = JSON.stringify(next, null, '\t');
    if (getState().canEdit) docs.update(this.path, this.saved, `canvas:${this.tabId}`);
  }
  change(op: BoardOp) {
    if (this.board && this.canEdit) this.commit(applyChange(this.board, op));
  }
  private swap(from: string[], to: string[]) {
    const next = from.pop();
    if (!next || !this.board) return;
    to.push(JSON.stringify(this.board));
    this.commit(JSON.parse(next) as Board, false);
  }
  undo = () => this.swap(this.past, this.ahead);
  redo = () => this.swap(this.ahead, this.past);

  /** Words still being typed are kept as one change before anything else happens. */
  flush() {
    const from = this.before;
    this.before = null;
    if (from && this.board && this.board !== from && JSON.stringify(this.board) !== JSON.stringify(from)) this.commit(this.board, true, from);
    if (this.state.editing || this.state.naming) this.set({ editing: null, naming: null });
  }

  setTool(tool: Tool, focus = true) {
    this.gesture?.cancel();
    if (tool !== 'select') {
      this.flush();
      this.set({ chosen: new Set() });
    }
    this.set({ tool });
    if (focus) this.focus();
  }

  /** A free place near the middle of the window for something this big (its centre). */
  free(width: number, height: number): Point {
    const c = this.view.centre();
    const at = freeNear((this.board?.nodes ?? []).filter((n) => n.type !== 'group'), { x: c.x - width / 2, y: c.y - height / 2, width, height });
    return { x: at.x + width / 2, y: at.y + height / 2 };
  }
}

/** What has the keys can go with a change (a button beside a card, once the card is gone; Undo, with nothing left to
 *  undo): then the paper has them. */
export function useKeysBack(c: { view: Viewer; subscribe(fn: () => void): () => void; focus(): void }) {
  useEffect(() => {
    let frame = 0;
    const off = c.subscribe(() => {
      const had = document.activeElement;
      if (frame || had === c.view.surface || !c.view.surface?.closest('.cv')?.contains(had)) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const has = document.activeElement;
        if (!has || has === document.body || has.matches(':disabled')) c.focus();
      });
    });
    return () => {
      off();
      cancelAnimationFrame(frame);
    };
  }, [c]);
}

/** Part of what a canvas (or a drawing) holds; drawn again only when that part changes. */
export const useCanvas = <S, T>(c: { state: S; subscribe(fn: () => void): () => void }, pick: (s: S) => T): T => useSyncExternalStore(c.subscribe, () => pick(c.state));
