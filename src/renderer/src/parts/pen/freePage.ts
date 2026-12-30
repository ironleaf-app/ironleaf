// A page laid out freely, as the pen sees it. Ink on the words or a picture of a box is tied to them, and goes where the
// box goes; ink on the bare paper stays where it was drawn.

import type { EditorView } from '@codemirror/view';
import { TOP } from '../../../../shared/free-page';
import type { Box, Stand } from '../../../../shared/ink-layout';
import { tieTo } from '../../../../shared/ink-tie';
import { ON_PAGE, type InkOn, type Tie } from '../../../../shared/note-ink';
import { freeOn } from '../../editor/freeDesk';
import { EditorPage } from './editorPage';
import { cornerStand, mostlyOn, type Page, type PageWord, type Place } from './page';

const pages = new WeakMap<EditorView, EditorPage>();
const pageOf = (view: EditorView): EditorPage => pages.get(view) ?? pages.set(view, new EditorPage(view)).get(view)!;
/** A box, and the line of the note its words begin on. */
interface On {
  page: EditorPage;
  first: number;
}

class FreeInk implements Page {
  readonly wide = true;
  constructor(readonly view: EditorView) {}
  get scroller(): HTMLElement {
    return this.view.scrollDOM;
  }
  sheet(): HTMLElement {
    return this.view.scrollDOM;
  }
  private corner(): Place | null {
    const paper = freeOn(this.view)?.dom.getBoundingClientRect();
    return paper ? { tie: ON_PAGE, stand: cornerStand(paper.left, paper.top - TOP) } : null;
  }
  private at(line: number): On | null {
    const at = freeOn(this.view)?.boxAt(line);
    return at ? { page: pageOf(at.box.view), first: at.first } : null;
  }
  private under(over: Box): On | null {
    const at = freeOn(this.view)?.under(over, mostlyOn);
    return at ? { page: pageOf(at.box.view), first: at.first } : null;
  }
  /** From a box's own lines to the note's. */
  private out({ first }: On, place: Place | null): Place | null {
    if (!place) return null;
    const { tie } = place;
    return { tie: tieTo(this.view.state.doc.toString().split('\n'), first + tie.line, tie.from, tie.to, tie.on, tie.lines), stand: open(place.stand) };
  }

  stand(tie: Tie): Stand | null {
    if (tie.on === 'page') return this.corner()?.stand ?? null;
    const on = this.at(tie.line);
    const stand = on?.page.stand({ ...tie, line: tie.line - on.first });
    return stand ? open(stand) : null;
  }
  tie(over: Box, how?: InkOn): Place | null {
    const on = this.under(over);
    return (on && this.out(on, on.page.tie(over, how))) || this.corner();
  }
  words(over: Box): PageWord[] {
    const on = this.under(over);
    return on ? on.page.words(over).map((w) => ({ ...w, line: w.line + on.first })) : [];
  }
  tieWords(first: PageWord, last: PageWord): Place | null {
    const on = this.at(first.line);
    return on && this.out(on, on.page.tieWords({ ...first, line: first.line - on.first }, { ...last, line: last.line - on.first }));
  }
  tieLines(over: Box, side: 'left' | 'right'): Place | null {
    const on = this.under(over);
    return on && this.out(on, on.page.tieLines(over, side));
  }
  chosen(): Place | null {
    const view = freeOn(this.view)?.typing;
    const on = view && this.at(this.view.state.doc.lineAt(this.view.state.selection.main.head).number - 1);
    return on && on.page.view === view ? this.out(on, on.page.chosen()) : null;
  }
}
/** Ink may go past the edge of its box: there is paper all round it. */
const open = (stand: Stand): Stand => ({ ...stand, edge: { left: -1e6, right: 1e6 } });

/** The note being written, laid out freely or not: whichever it is now. */
export class WritingPage implements Page {
  private readonly plain: EditorPage;
  private readonly free: FreeInk;
  constructor(private readonly view: EditorView) {
    this.plain = new EditorPage(view);
    this.free = new FreeInk(view);
  }
  private get now(): EditorPage | FreeInk {
    return freeOn(this.view) ? this.free : this.plain;
  }
  get wide(): boolean {
    return this.now === this.free;
  }
  get scroller(): HTMLElement {
    return this.view.scrollDOM;
  }
  sheet(): HTMLElement {
    return this.view.scrollDOM;
  }
  stand(tie: Tie): Stand | null {
    return this.now.stand(tie);
  }
  tie(over: Box, on?: InkOn): Place | null {
    return this.now.tie(over, on);
  }
  words(over: Box): PageWord[] {
    return this.now.words(over);
  }
  tieWords(first: PageWord, last: PageWord): Place | null {
    return this.now.tieWords(first, last);
  }
  tieLines(over: Box, side: 'left' | 'right'): Place | null {
    return this.now.tieLines(over, side);
  }
  chosen(): Place | null {
    return this.now.chosen();
  }
}
