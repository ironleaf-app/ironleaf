// The names of a set of tabs, along its top: the same while writing and while reading. While writing they can also be
// added, named, moved and taken out, each by the pointer, by the keys and from the menu.

import { openMenu, type MenuItem } from '../../components/Menu';
import { isEnterKey } from '../../lib/enterKey';
import { tool } from './tools';

/** Which tab of each set was open, by note. It is only this window's: the file doesn't say. */
const last = new Map<string, number>();
const keyOf = (path: string, nth: number) => `${path}\n${nth}`;
export const openTab = (path: string, nth: number, of: number): number => Math.min(of - 1, last.get(keyOf(path, nth)) ?? 0);
export const setOpenTab = (path: string, nth: number, tab: number): void => void last.set(keyOf(path, nth), tab);

export interface StripHost {
  /** `keys` when it was chosen with the keyboard, and the keys stay on the names. */
  open(nth: number, keys?: boolean): void;
  edit?: {
    add(name: string): void;
    rename(nth: number, name: string): void;
    move(nth: number, to: number): void;
    remove(nth: number): void;
    /** The tabs undone, every part left on the page. */
    plain(): void;
  };
}

export class Strip {
  readonly dom = document.createElement('div');
  private names: string[] = [];
  private on = 0;
  private readonly mark = document.createElement('i');
  private dragged = -1;
  /** A name asked for as soon as the new tab is drawn. */
  private name = -1;

  constructor(private readonly host: StripHost) {
    this.dom.className = 'x-make-strip';
    this.dom.setAttribute('role', 'tablist');
    this.mark.className = 'x-make-mark';
    this.dom.addEventListener('keydown', (e) => this.keys(e));
  }

  draw(names: readonly string[], on: number): void {
    const { edit } = this.host;
    const had = this.dom.contains(document.activeElement);
    if (names.join('\n') !== this.names.join('\n') || !this.dom.childElementCount) {
      this.names = [...names];
      this.dom.replaceChildren(...names.map((n, i) => this.tab(n, i)), ...(edit ? [tool('plus', 'Add a tab', () => this.addOne())] : []), this.mark);
    }
    this.on = on;
    this.tabs().forEach((b, i) => {
      b.setAttribute('aria-selected', String(i === on));
      b.tabIndex = i === on ? 0 : -1;
    });
    if (had) this.tabs()[on]?.focus({ preventScroll: true });
    if (this.name >= 0 && this.name < names.length) {
      const nth = this.name;
      this.name = -1;
      requestAnimationFrame(() => this.rename(nth));
    }
    requestAnimationFrame(() => this.place());
  }
  /** The line under the open one glides to it. */
  place(): void {
    const tab = this.tabs()[this.on];
    if (!tab?.offsetWidth) return;
    this.mark.style.width = `${tab.offsetWidth}px`;
    this.mark.style.transform = `translate(${tab.offsetLeft}px, ${tab.offsetTop + tab.offsetHeight - 2}px)`;
    // It glides between tabs, but not in from nowhere the first time.
    requestAnimationFrame(() => (this.mark.dataset.set = ''));
  }
  focus(): void {
    this.tabs()[this.on]?.focus();
  }

  private tabs(): HTMLButtonElement[] {
    return [...this.dom.querySelectorAll<HTMLButtonElement>('[role=tab]')];
  }
  private tab(name: string, nth: number): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'tab');
    b.textContent = name;
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', () => this.host.open(nth));
    if (!this.host.edit) return b;
    b.addEventListener('dblclick', () => this.rename(nth));
    b.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openMenu(e, this.menu(nth));
    });
    b.draggable = true;
    b.addEventListener('dragstart', (e) => {
      this.dragged = nth;
      e.dataTransfer!.effectAllowed = 'move';
      e.dataTransfer!.setData('text/plain', name);
      e.stopPropagation();
    });
    b.addEventListener('dragend', () => this.drop(-1));
    b.addEventListener('dragover', (e) => {
      if (this.dragged < 0) return;
      e.preventDefault();
      e.stopPropagation();
      const after = e.offsetX > b.offsetWidth / 2;
      this.tabs().forEach((t) => (t === b ? (t.dataset.drop = after ? 'after' : 'before') : delete t.dataset.drop));
    });
    b.addEventListener('drop', (e) => {
      if (this.dragged < 0) return;
      e.preventDefault();
      e.stopPropagation();
      const to = nth + (b.dataset.drop === 'after' ? 1 : 0);
      this.drop(to > this.dragged ? to - 1 : to);
    });
    return b;
  }
  private drop(to: number): void {
    const from = this.dragged;
    this.dragged = -1;
    this.tabs().forEach((t) => delete t.dataset.drop);
    if (to >= 0 && from >= 0 && to !== from) this.host.edit!.move(from, to);
  }

  private addOne(): void {
    this.name = this.names.length;
    this.host.edit!.add(`Tab ${this.names.length + 1}`);
  }
  private menu(nth: number): MenuItem[] {
    const edit = this.host.edit!;
    const end = this.names.length - 1;
    return [
      { label: 'Rename', icon: 'edit', hotkey: 'F2', run: () => this.rename(nth) },
      { label: 'Add a tab', icon: 'plus', run: () => this.addOne() },
      { separator: true },
      { label: 'Move left', icon: 'back', disabled: nth === 0, run: () => edit.move(nth, nth - 1) },
      { label: 'Move right', icon: 'forward', disabled: nth === end, run: () => edit.move(nth, nth + 1) },
      { separator: true },
      { label: 'Undo the tabs, keep every word', icon: 'text', run: () => edit.plain() },
      { label: `Take out ${this.names[nth]} and its words`, icon: 'trash', danger: true, run: () => edit.remove(nth) },
    ];
  }
  /** The name typed where it stands. Enter keeps it, Escape leaves it. */
  rename(nth: number): void {
    const b = this.tabs()[nth];
    if (!b || !this.host.edit) return;
    const box = document.createElement('input');
    box.className = 'x-make-rename';
    box.value = this.names[nth];
    box.setAttribute('aria-label', 'Name of the tab');
    let done = false;
    const end = (keep: boolean, keys: boolean) => {
      if (done) return;
      done = true;
      const to = box.value.trim();
      box.replaceWith(b);
      if (keep && to && to !== this.names[nth]) this.host.edit!.rename(nth, to);
      if (keys) this.host.open(nth);
    };
    box.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (isEnterKey(e) || e.key === 'Escape') (e.preventDefault(), end(e.key !== 'Escape', true));
    });
    box.addEventListener('blur', () => end(true, false));
    b.replaceWith(box);
    box.focus();
    box.select();
  }

  private keys(e: KeyboardEvent): void {
    const nth = this.tabs().indexOf(e.target as HTMLButtonElement);
    if (nth < 0) return;
    const { edit } = this.host;
    const end = this.names.length - 1;
    const to = { ArrowLeft: nth ? nth - 1 : end, ArrowRight: nth < end ? nth + 1 : 0, Home: 0, End: end }[e.key];
    if (to !== undefined && !e.ctrlKey && !e.metaKey && !e.altKey) this.host.open(to, true);
    else if (to !== undefined && edit && e.ctrlKey && !e.altKey && to !== nth) edit.move(nth, to);
    else if (e.key === 'F2' && edit) this.rename(nth);
    else if (e.key === 'Delete' && edit) edit.remove(nth);
    else if (e.key === 'ArrowDown') this.host.open(nth);
    else if ((e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) && edit) openMenu(e.target as HTMLElement, this.menu(nth));
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
}
