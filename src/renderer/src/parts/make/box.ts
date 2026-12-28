// A block of somebody's own where it stands in a note, the same while writing and while reading: running in its sealed
// frame, or as its own plain words when it has not been let run here, when there is none of that name, or when it is off.

import { cleanValue, type BlockChange } from '../../../../shared/block-frame';
import { blockLines, type BlockFound } from '../../../../shared/block-note';
import { isPrivatePath } from '../../../../shared/private';
import { openMenu, type MenuItem } from '../../components/Menu';
import { showError } from '../../state/store';
import { findBlock, forgetBlocks, onBlocks } from './known';
import { Sealed } from './sealed';
import { openBlock } from './open';
import { button, el, tool } from './tools';

export interface BoxHost {
  name: string;
  /** The note it is in. */
  path: string;
  canEdit: boolean;
  change(changes: BlockChange[]): void;
  /** Its lines opened to be typed in, and taking it out of the note; neither while the note is only read. */
  words?(): void;
  remove?(): void;
  grew?(): void;
  out?(): void;
}

/** The lines of a block as anybody can read them. */
export function wordsOf(source: string): HTMLElement {
  const list = el('dl', 'x-make-words');
  for (const [name, value] of blockLines(source)) list.append(el('dt', '', name), el('dd', '', cleanValue(value)));
  if (!list.childElementCount) list.append(el('dt', '', source.trim() ? source.trim().slice(0, 600) : 'It has no lines yet.'));
  return list;
}

const boxes = new WeakMap<Element, BlockBox>();
export const boxOf = (at: Element | null | undefined): BlockBox | undefined => {
  const dom = at?.closest('.x-make-block');
  return dom ? boxes.get(dom) : undefined;
};

export class BlockBox {
  readonly dom = el('section', 'x-make-block');
  private sealed: Sealed | null = null;
  private block: BlockFound | null = null;
  private readonly unhear: () => void;
  private left = false;

  constructor(readonly host: BoxHost, private source: string) {
    this.dom.setAttribute('aria-label', `${host.name || 'Block'}, a block`);
    this.dom.dataset.name = host.name;
    boxes.set(this.dom, this);
    this.unhear = onBlocks(() => void this.look());
    this.dom.addEventListener('contextmenu', (e) => {
      if ((e.target as Element).closest('iframe')) return;
      e.preventDefault();
      e.stopPropagation();
      openMenu(e, this.items());
    });
    void this.look();
  }

  /** The note's words for it have changed. */
  take(source: string): void {
    if (source === this.source) return;
    this.source = source;
    if (this.sealed) this.sealed.lines(blockLines(source));
    else void this.look();
  }
  gone(): void {
    this.left = true;
    this.unhear();
    this.sealed?.gone();
  }
  focus(): void {
    if (this.sealed) this.sealed.focus();
    else this.dom.querySelector<HTMLElement>('button')?.focus();
  }

  private async look(): Promise<void> {
    const block = await findBlock(this.host.name, this.host.path).catch(() => null);
    if (this.left) return;
    const was = this.block;
    this.block = block;
    if (block?.may && this.sealed && was && JSON.stringify(was.code) === JSON.stringify(block.code)) return;
    if (block?.may && this.sealed) return this.sealed.code(block.code);
    this.sealed?.gone();
    this.sealed = null;
    if (block?.may) this.run(block);
    else this.waits(block);
    this.host.grew?.();
  }

  private run(block: BlockFound): void {
    this.sealed = new Sealed({
      name: block.name,
      code: block.code,
      lines: blockLines(this.source),
      canEdit: this.host.canEdit,
      ready: block.ready,
      secret: isPrivatePath(this.host.path),
      change: (c) => this.host.change(c),
      grew: () => this.host.grew?.(),
      out: () => this.host.out?.(),
      wrong: (words) => this.wrong(words),
      started: () => this.dom.querySelector('.x-make-wrong')?.remove(),
    });
    const bar = el('div', 'x-make-bar');
    if (this.host.words && this.host.canEdit) bar.append(tool('pencil', 'Change its lines', () => this.host.words!()));
    bar.append(tool('code', 'See inside', () => openBlock(block)), tool('more', 'More', (at) => openMenu(at, this.items())));
    this.dom.dataset.state = 'runs';
    this.dom.replaceChildren(this.sealed.dom, bar);
  }
  /** It may not run, or there is nothing to run: its words, and what can be done about it. */
  private waits(block: BlockFound | null): void {
    const say = el('p', 'x-make-say');
    if (block) {
      say.append(block.known ? 'This block has changed since it last ran on this PC.' : 'This block hasn’t run on this PC.', button('See what it does', 'quiet', () => openBlock(block)), button('Let it run', 'quiet', () => void this.let(block)));
    } else {
      say.append(this.host.name ? `There’s no block called “${this.host.name}” in your notes.` : 'This block has no name.', button('See your blocks', 'quiet', () => openBlock(null)));
    }
    this.dom.dataset.state = block ? 'waits' : 'missing';
    this.dom.replaceChildren(el('p', 'x-make-name', this.host.name || 'Block'), wordsOf(this.source), say);
  }
  private wrong(words: string): void {
    this.dom.querySelector('.x-make-wrong')?.remove();
    const p = el('p', 'x-make-wrong');
    p.setAttribute('role', 'status');
    p.append(`Something in this block went wrong: ${words.replace(/^Uncaught (?:\w*Error: )?/, '')}`, button('See inside', 'quiet', () => openBlock(this.block)));
    this.dom.append(p);
    this.host.grew?.();
  }
  private async let(block: BlockFound): Promise<void> {
    try {
      await window.nv.make.allow(block.code, block.name);
      forgetBlocks();
    } catch (e) {
      showError(e);
    }
  }

  items(): MenuItem[] {
    const { block, host } = this;
    return [
      ...(host.words && host.canEdit ? [{ label: 'Change its lines', icon: 'pencil', run: () => host.words!() } satisfies MenuItem] : []),
      ...(block && !block.may ? [{ label: 'Let it run', icon: 'play', run: () => void this.let(block) } satisfies MenuItem] : []),
      { label: block ? 'See inside' : 'See your blocks', icon: 'code', run: () => openBlock(block) },
      ...(host.remove && host.canEdit ? [{ separator: true } as MenuItem, { label: 'Take it out of the note', icon: 'trash', danger: true, run: () => host.remove!() } satisfies MenuItem] : []),
    ];
  }
}
