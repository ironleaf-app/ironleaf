// Pop-out windows (3.1 wave C, 9 Dec 2026; ironleaf-wave3.md #27). Any note or page in its own window, for a second
// screen: the same page the main window draws, opened with ?popout=<place>, which shows that one page with no side
// bars (src/renderer/src/lib/popout.ts). Every pop-out talks to the same main side, so a change saved in one shows in
// the other (vault:changed reaches every window), and the open pop-outs (what each shows, and where) are kept in
// popouts.json beside the app's settings, so they come back after a restart. Closing a pop-out yourself forgets it;
// quitting keeps it for next time. A pop-out saves everything before it goes, like the main window.

import { BrowserWindow, screen, shell, type WebContents } from 'electron';
import { promises as fsp, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  cleanPopouts,
  isStickyPopout,
  onSomeScreen,
  popoutKey,
  popoutQuery,
  STICKY_POPOUT_DEFAULT_HEIGHT,
  STICKY_POPOUT_DEFAULT_WIDTH,
  STICKY_POPOUT_MIN_HEIGHT,
  STICKY_POPOUT_MIN_WIDTH,
  type PopoutBounds,
  type PopoutPlace,
  type PopoutSaved,
} from '../shared/popout';
import { areaFor, fitToWorkArea } from '../shared/window-bounds';

export interface PopoutDeps {
  dataDir: string;
  preload: string;
  renderer: { devUrl?: string; file: string };
  icon?: string;
  webPreferences(preload: string): Electron.WebPreferences;
  /** The zoom the main window uses at this window's size. */
  zoomFor(w: BrowserWindow): number;
  /** The channel name for a page event (the preload's prefix). */
  channel(name: string): string;
  closeRequest: string;
  flushMs: number;
  log?(message: string): void;
}

interface Open {
  win: BrowserWindow;
  place: PopoutPlace;
  /** Released when its page says everything is saved. */
  ready: (() => void) | null;
}

export const POPOUTS_FILE = 'popouts.json';

/** How long a closed pop-out still counts as open, should the app turn out to be quitting. */
const JUST_CLOSED_MS = 4000;

/** Events for the main window alone. */
const MAIN_ONLY = new Set(['edit:context', 'note:show', 'note:reveal', 'vault:open-place', 'agents:show', 'modules:open', 'loose:pick']);

export class PopoutWindows {
  private open = new Map<number, Open>();
  private quitting = false;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  /** Pop-outs that closed a moment ago: a quit that closed them before saying it was quitting still keeps them. */
  private justClosed: (PopoutSaved & { at: number })[] = [];

  constructor(private deps: PopoutDeps) {}

  private file(): string {
    return path.join(this.deps.dataDir, POPOUTS_FILE);
  }

  /** The pop-outs kept from last time. */
  saved(): PopoutSaved[] {
    try {
      return cleanPopouts(JSON.parse(readFileSync(this.file(), 'utf8')));
    } catch {
      return [];
    }
  }

  private keep(): void {
    if (this.quitting) return;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      const list: PopoutSaved[] = [...this.open.values()].filter((o) => !o.win.isDestroyed()).map((o) => ({ place: o.place, bounds: o.win.getNormalBounds() }));
      void fsp.writeFile(this.file(), JSON.stringify({ version: 1, windows: list }, null, 2), 'utf8').catch((err) => this.deps.log?.(`pop-outs: could not keep the list (${err instanceof Error ? err.message : String(err)})`));
    }, 400);
    this.saveTimer.unref?.();
  }

  /** Whether a page is one of the pop-outs (they may ask the main side what the window asks). */
  owns(contents: WebContents): boolean {
    for (const o of this.open.values()) if (!o.win.isDestroyed() && o.win.webContents === contents) return true;
    return false;
  }

  /** Every pop-out's page, for events the whole app hears. */
  contents(): WebContents[] {
    return [...this.open.values()].filter((o) => !o.win.isDestroyed()).map((o) => o.win.webContents);
  }

  /** An event the whole app hears, to every pop-out too, except the ones that move the main window to a page or
   *  open its menus (a note shown from Quick capture, a place asked for, a right-click in the main window). */
  send(channel: string, payload: unknown): void {
    if (MAIN_ONLY.has(channel)) return;
    for (const c of this.contents()) if (!c.isDestroyed()) c.send(this.deps.channel(channel), payload);
  }

  /** Links open in the browser, the page never navigates away, and a right-click draws this window's own menu. */
  private wire(contents: WebContents): void {
    contents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url) || url.startsWith('mailto:') || /^tel:\+?\d{5,15}$/.test(url)) void shell.openExternal(url);
      return { action: 'deny' };
    });
    contents.on('will-navigate', (event, url) => {
      if (url !== contents.getURL()) event.preventDefault();
    });
    contents.on('will-attach-webview', (event) => event.preventDefault());
    contents.on('context-menu', (_event, params) => {
      contents.send(this.deps.channel('edit:context'), {
        x: params.x,
        y: params.y,
        misspelled: params.misspelledWord || '',
        suggestions: (params.dictionarySuggestions || []).slice(0, 6),
        selection: (params.selectionText || '').slice(0, 2000),
        editable: params.isEditable,
        canCut: params.editFlags.canCut,
        canCopy: params.editFlags.canCopy,
        canPaste: params.editFlags.canPaste,
        link: params.linkURL || '',
      });
    });
  }

  /** A pop-out's page saved everything: its close may go on. True when the sender was a pop-out. */
  closeReady(contents: WebContents): boolean {
    for (const o of this.open.values()) {
      if (!o.win.isDestroyed() && o.win.webContents === contents) {
        o.ready?.();
        o.ready = null;
        return true;
      }
    }
    return false;
  }

  /** What a pop-out now shows (it moved to another note): kept for next time, and its title. */
  report(contents: WebContents, place: unknown, title?: unknown): void {
    const clean = cleanPopouts({ windows: [{ place }] })[0]?.place;
    if (!clean) return;
    for (const o of this.open.values()) {
      if (o.win.isDestroyed() || o.win.webContents !== contents) continue;
      o.place = clean;
      if (typeof title === 'string' && title.trim()) o.win.setTitle(`${title.trim().slice(0, 120)} · Ironleaf`);
      this.keep();
    }
  }

  /** Sets always-on-top pinning for an open pop-out window (used by floating desktop sticky windows). */
  setAlwaysOnTop(contents: WebContents, pinned: boolean): boolean {
    for (const o of this.open.values()) {
      if (o.win.isDestroyed() || o.win.webContents !== contents) continue;
      if (typeof o.win.setAlwaysOnTop === 'function') o.win.setAlwaysOnTop(pinned, 'floating');
      if (isStickyPopout(o.place)) {
        o.place = { ...o.place, alwaysOnTop: pinned };
        this.keep();
      }
      return typeof o.win.isAlwaysOnTop === 'function' ? o.win.isAlwaysOnTop() : pinned;
    }
    return false;
  }

  /** Toggles always-on-top pinning for an open pop-out window and returns the resulting pinned state. */
  toggleAlwaysOnTop(contents: WebContents): boolean {
    for (const o of this.open.values()) {
      if (o.win.isDestroyed() || o.win.webContents !== contents) continue;
      const current =
        typeof o.win.isAlwaysOnTop === 'function'
          ? o.win.isAlwaysOnTop()
          : isStickyPopout(o.place)
            ? o.place.alwaysOnTop !== false
            : false;
      return this.setAlwaysOnTop(contents, !current);
    }
    return false;
  }

  /** A place in its own window (one already showing it comes forward instead). */
  pop(place: PopoutPlace, bounds?: PopoutBounds): BrowserWindow {
    // A pop-out opening means the app is not on its way out (the main window closed and came back: keep the list again).
    this.quitting = false;
    const key = popoutKey(place);
    const sticky = isStickyPopout(place);
    for (const o of this.open.values()) {
      if (!o.win.isDestroyed() && popoutKey(o.place) === key) {
        if (o.win.isMinimized()) o.win.restore();
        if (sticky && place.alwaysOnTop !== undefined && typeof o.win.setAlwaysOnTop === 'function') {
          o.win.setAlwaysOnTop(place.alwaysOnTop, 'floating');
          o.place = { ...o.place, ...place };
          this.keep();
        }
        o.win.show();
        o.win.focus();
        return o.win;
      }
    }
    // A new one sits a step down and right of the last, so two never hide each other.
    // Floating sticky windows cascade at sticky dimensions (320×360) rather than inheriting a 900×1000 note size.
    const liveSameKind = [...this.open.values()].filter((o) => !o.win.isDestroyed() && isStickyPopout(o.place) === sticky);
    const last = (liveSameKind.length ? liveSameKind : [...this.open.values()].filter((o) => !o.win.isDestroyed())).pop()?.win.getNormalBounds();
    const defaultSize = sticky
      ? { width: STICKY_POPOUT_DEFAULT_WIDTH, height: STICKY_POPOUT_DEFAULT_HEIGHT }
      : { width: 900, height: 1000 };
    const place2 =
      bounds ??
      (last
        ? {
            x: last.x + (sticky ? 28 : 32),
            y: last.y + (sticky ? 28 : 32),
            width: sticky ? STICKY_POPOUT_DEFAULT_WIDTH : last.width,
            height: sticky ? STICKY_POPOUT_DEFAULT_HEIGHT : last.height,
          }
        : undefined);
    // Its corner on a screen that is there now, else wherever the system puts a new window.
    const areas = screen.getAllDisplays().map((d) => d.workArea);
    const reachable = !!place2 && onSomeScreen(place2, areas);
    // Never past the screen's usable area (3.1.1): a size kept from a bigger screen, or the first 900x1000 on a laptop.
    const asked = place2 ? { ...(reachable ? { x: place2.x, y: place2.y } : {}), width: place2.width, height: place2.height } : defaultSize;
    const fit = areas.length ? fitToWorkArea(asked, !('x' in asked) ? [screen.getPrimaryDisplay().workArea] : areas) : null;
    // 3.2: at the work area's edge the step clamps back onto the last pop-out; wrap to the top-left instead.
    const area = last && fit && fit.x === last.x && fit.y === last.y && fit.width === last.width && fit.height === last.height ? (areaFor(last, areas) ?? areas[0]) : null;
    const openAt = area && place2 ? fitToWorkArea({ x: area.x, y: area.y, width: place2.width, height: place2.height }, areas) : fit;
    const pinned = sticky ? place.alwaysOnTop !== false : false;
    const win = new BrowserWindow({
      ...(openAt ? { ...(openAt.placed ? { x: openAt.x, y: openAt.y } : {}), width: openAt.width, height: openAt.height } : asked),
      minWidth: sticky ? STICKY_POPOUT_MIN_WIDTH : 420,
      minHeight: sticky ? STICKY_POPOUT_MIN_HEIGHT : 360,
      show: false,
      title: sticky ? 'Sticky note · Ironleaf' : 'Ironleaf',
      backgroundColor: '#ffffff',
      ...(sticky ? { alwaysOnTop: pinned, skipTaskbar: false, maximizable: false, fullscreenable: false } : {}),
      ...(this.deps.icon ? { icon: this.deps.icon } : {}),
      autoHideMenuBar: true,
      webPreferences: this.deps.webPreferences(this.deps.preload),
    });
    if (sticky && typeof win.setAlwaysOnTop === 'function') {
      win.setAlwaysOnTop(pinned, 'floating');
    }
    win.removeMenu();
    const entry: Open = { win, place, ready: null };
    this.open.set(win.id, entry);
    win.once('ready-to-show', () => win.show());
    win.webContents.on('dom-ready', () => {
      try {
        win.webContents.setZoomFactor(this.deps.zoomFor(win));
      } catch {
        // Shown at 100%.
      }
    });
    for (const e of ['resize', 'move'] as const) win.on(e as 'resize', () => this.keep());
    // Saves first, like the main window (F2): the page flushes its notes, then the window goes.
    let allow = false;
    let closing = false;
    let flushTimer: ReturnType<typeof setTimeout> | null = null;
    win.on('close', (event) => {
      if (allow) return;
      event.preventDefault();
      // Asked twice (a double click, a quit as it closes): the first ask is still saving.
      if (closing) return;
      closing = true;
      void (async () => {
        const flushed = await new Promise<boolean>((resolve) => {
          flushTimer = setTimeout(() => resolve(false), this.deps.flushMs);
          entry.ready = () => {
            if (flushTimer) clearTimeout(flushTimer);
            flushTimer = null;
            resolve(true);
          };
          if (!win.isDestroyed()) win.webContents.send(this.deps.channel(this.deps.closeRequest), null);
        });
        if (!flushed) this.deps.log?.('A pop-out window closed with saves still waiting.');
        allow = true;
        if (!win.isDestroyed()) win.close();
      })();
    });
    let lastBounds = win.getNormalBounds();
    for (const e of ['resize', 'move'] as const) win.on(e as 'resize', () => (lastBounds = win.getNormalBounds()));
    win.on('closed', () => {
      if (flushTimer) clearTimeout(flushTimer);
      flushTimer = null;
      entry.ready = null;
      this.open.delete(win.id);
      this.justClosed = [...this.justClosed.filter((c) => Date.now() - c.at < JUST_CLOSED_MS), { place: entry.place, bounds: lastBounds, at: Date.now() }];
      this.keep();
    });
    this.wire(win.webContents);
    const query = popoutQuery(place);
    if (this.deps.renderer.devUrl) void win.loadURL(`${this.deps.renderer.devUrl}${this.deps.renderer.devUrl.includes('?') ? '&' : '?'}popout=${encodeURIComponent(query)}`);
    else void win.loadFile(this.deps.renderer.file, { query: { popout: query } });
    this.keep();
    return win;
  }

  /** The pop-outs from last time, opened again (once the notes are open). */
  restore(): void {
    this.quitting = false;
    if (this.open.size) return;
    const list = this.saved();
    this.deps.log?.(`pop-outs: ${list.length} to open again`);
    for (const s of list) this.pop(s.place, s.bounds);
  }

  /** The app is going: every pop-out closes, and the list stays for next time. */
  closeAll(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (!this.quitting) {
      const recent = this.justClosed.filter((c) => Date.now() - c.at < JUST_CLOSED_MS).map(({ place, bounds }) => ({ place, ...(bounds ? { bounds } : {}) }));
      const list: PopoutSaved[] = cleanPopouts({ windows: [...recent, ...[...this.open.values()].filter((o) => !o.win.isDestroyed()).map((o) => ({ place: o.place, bounds: o.win.getNormalBounds() }))] });
      try {
        writeFileSync(this.file(), JSON.stringify({ version: 1, windows: list }, null, 2), 'utf8');
      } catch (err) {
        this.deps.log?.(`pop-outs: could not keep the list (${err instanceof Error ? err.message : String(err)})`);
      }
    }
    this.quitting = true;
    for (const o of [...this.open.values()]) if (!o.win.isDestroyed()) o.win.close();
  }
}
