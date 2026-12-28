// SPDX-License-Identifier: AGPL-3.0-or-later
// The phone's screens. Each page is a sheet on the desk; what you write with and where you go is at the foot, by your
// thumb. One line writes and finds: what is typed there shows what it would do, and Enter does the first of them.
// Everything drawn is built as elements (never as markup), and a page is drawn again whole when something changes: what
// is half typed is kept here, not in the page, so a sync that lands while you type never takes your words.

import type { DecryptedChannelMessage, TeamChannel } from './channels';
import { Controller, type Snapshot, type VaultChoice } from './controller';
import {
  applyFormatAction,
  joinFrontmatter,
  resolveWikilinkTarget,
  splitFrontmatter,
  type FormatAction,
} from './editor';
import { renderMarkdown, type RenderMarkdownOptions } from './markdown';
import { isoToday, search, type NoteRec } from './model';
import { formatElapsed, PhoneAudioRecorder, type RecorderState } from './recorder';
import { placeWords, plainLine, sayWords } from '../../src/renderer/src/desk/words';
import { plainSnippet } from '../../src/shared/notes-list';
import { parseDue } from '../../src/shared/capture';
import { splitLineIdentity } from '../../src/shared/one-task';
import { rowDay } from '../../src/shared/task-query';
import type { VaultTask } from '../../src/shared/tasks';

export type TabId = 'today' | 'tasks' | 'notes' | 'channels' | 'record' | 'vault';
type TaskFilter = 'open' | 'due' | 'done' | 'all';
type ThemeChoice = 'system' | 'dark' | 'light';

const THEME_KEY = 'il.phone.theme';
/** The desk's colour in each light, for the phone's own bar over the page. */
const DESK = { light: '#e2dccd', dark: '#14171a' } as const;
const QUICK_REACTIONS = ['👍', '✅', '❤️', '🔥', '👀'] as const;
const PLACES: Record<TabId, string> = { today: 'Today', tasks: 'Tasks', notes: 'Notes', channels: 'Channels', record: 'Record', vault: 'Vault' };

type Child = Node | string | null | undefined | false;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: { className?: string; text?: string; attrs?: Record<string, string>; on?: Record<string, EventListener> } = {},
  children: Child[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (props.className) node.className = props.className;
  if (props.text !== undefined) node.textContent = props.text;
  if (props.attrs) for (const [k, v] of Object.entries(props.attrs)) node.setAttribute(k, v);
  if (props.on) for (const [k, fn] of Object.entries(props.on)) node.addEventListener(k, fn);
  for (const child of children) {
    if (!child) continue;
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

/** A word you press. */
function btn(text: string, go: () => void, kind = '', attrs: Record<string, string> = {}): HTMLButtonElement {
  return el('button', { className: 'btn', text, attrs: { type: 'button', ...(kind ? { 'data-kind': kind } : {}), ...attrs }, on: { click: go } });
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string> = {}): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

/** Ironleaf's leaf on its own: ink, with its folded corner in the leaf's green. */
export function brandMark(size = 24): SVGSVGElement {
  const svg = svgEl('svg', { viewBox: '205 205 612 612', width: String(size), height: String(size), 'aria-hidden': 'true', class: 'mark' });
  svg.append(
    svgEl('path', { class: 'ink', d: 'M319.57 679.87L228.81 770.63L253.37 795.19L344.13 704.43Z' }),
    svgEl('path', {
      class: 'ink',
      d: 'M299.82 724.18C318.24 513.57 216.06 307.13 438.63 265.03L620.66 230.59L585.59 415.99L374.03 627.55L396.45 649.97L608.01 438.41L793.41 403.34L758.97 585.37C716.87 807.94 510.43 705.76 299.82 724.18Z',
    }),
    svgEl('path', { class: 'fold', d: 'M654.13 224.26L799.74 369.87L620.16 403.84Z' }),
  );
  return svg;
}

/** The stroke a pen leaves in a box. */
function penStroke(): SVGSVGElement {
  const svg = svgEl('svg', { viewBox: '0 0 17 17', fill: 'none', stroke: 'currentColor', 'stroke-width': '2.4', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' });
  svg.append(svgEl('path', { d: 'M3.6 9.4 7 13 15.4 2.2' }));
  return svg;
}

const FORMAT_TOOLS: { action: FormatAction; label: string; title: string }[] = [
  { action: 'heading', label: 'H', title: 'Heading' },
  { action: 'bold', label: 'B', title: 'Bold' },
  { action: 'italic', label: 'I', title: 'Italic' },
  { action: 'checklist', label: '', title: 'Line to tick' },
  { action: 'bullet', label: '', title: 'List' },
  { action: 'wikilink', label: '[[ ]]', title: 'Link to a note' },
  { action: 'quote', label: '“', title: 'Quote' },
  { action: 'code', label: '</>', title: 'Code' },
];

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-AU')} ${n === 1 ? one : many}`;

const dayOf = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y!, m! - 1, d!);
};

const addDays = (iso: string, n: number) => {
  const d = dayOf(iso);
  d.setDate(d.getDate() + n);
  return isoToday(d);
};

/** "Thursday 10 December", with its year when that isn't this one. */
function dayTitle(iso: string): string {
  const d = dayOf(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d
    .toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })
    .replace(',', '');
}

/** "11 am", "2:30 pm", from "14:30" or a time. */
function clock(at: string | Date): string {
  const [h, m] = typeof at === 'string' ? at.split(':').map(Number) : [at.getHours(), at.getMinutes()];
  if (h === undefined || Number.isNaN(h)) return '';
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`;
}

/** A task's day as its row says it: "Today", "3 days late", "Fri 11 Dec". */
const dueDay = (due: string, today: string) => {
  const { words, tone } = rowDay(due, today);
  return { words: words.replace(',', ''), late: tone === 'late' };
};

/** When something was, as it is said now: "9:12 am" today, "yesterday", "Mon 7 Dec". */
function whenWords(at: Date, today: string, withTime = false): string {
  if (Number.isNaN(at.getTime())) return '';
  const iso = isoToday(at);
  if (iso === today) return clock(at);
  const day = iso === addDays(today, -1) ? 'yesterday' : iso === addDays(today, 1) ? 'tomorrow' : dayTitle(iso).replace(/^(\S{3})\S* (\d+) (\S{3})\S*/, '$1 $2 $3');
  return withTime ? `${day}, ${clock(at)}` : day;
}

/** A note's name as it is read: a day in words, and a dated note by what follows its day. */
function named(title: string): string {
  const m = /^(\d{4}-\d{2}-\d{2})(?:[ _-]+(.+))?$/.exec(title);
  return m ? (m[2] ?? dayTitle(m[1]!)) : title;
}

/** Where a note is kept: its folders, one inside the other. */
const folderOf = (path: string) => placeWords(path.split('/').slice(0, -1).join('/'));

/** As much of some words as fits, stopping where they stop: after a sentence, else before a comma, else between words. */
const cut = (words: string, most: number) => {
  if (words.length <= most) return words;
  const head = words.slice(0, most + 1);
  const last = (re: RegExp, keep: number) => [...head.matchAll(re)].reduce((at, m) => (m.index >= most / 4 ? m.index + keep : at), 0);
  return head.slice(0, last(/[.!?](?=\s)/g, 1) || last(/[,;:](?=\s)/g, 0) || last(/\s/g, 0) || most).trimEnd();
};

/** The line under a note's name: the first words it has to say, never its headings or a table's, as the desk picks them. */
const saysOf = (n: NoteRec) => cut(sayWords(plainSnippet(n.text), named(n.title)), 88);

function roleWords(role?: string): string {
  if (role === 'owner') return 'you own it';
  if (role === 'admin') return 'you help run it';
  return role === 'viewer' ? 'you can read it' : 'you can change it';
}

/** Something the line at the foot can do with what is typed there. */
interface Pick {
  say: string;
  sub?: string;
  go: () => void;
}

export class PhoneApp {
  private tab: TabId = 'today';
  private taskFilter: TaskFilter = 'open';
  /** What is typed in the line at the foot, and on Notes, what is looked for. */
  private line = '';
  private lineDay = '';
  private searchQuery = '';
  private openNotePath: string | null = null;
  private editingNotePath: string | null = null;
  private editFrontmatter = '';
  private editFieldCount = 0;
  private editDraft = '';
  private editOriginal = '';
  private editSaving = false;
  /** A note being started: its name and its words so far. */
  private starting: { title: string; body: string } | null = null;
  private recTitle = '';
  private recElapsedMs = 0;
  private recState: RecorderState = 'idle';
  private recError = '';
  private recSaving = false;
  private channelDraft = '';
  private channelReplyTo: { id: number; senderName: string; preview: string } | null = null;
  private channelSending = false;
  private reactingTo: number | null = null;
  private theme: ThemeChoice = 'system';
  private objectUrls: string[] = [];
  /** How far down each page was, so Back is back to the same line. */
  private readonly scrolls = new Map<string, number>();
  private shown = '';
  private firstMessage: number | null = null;
  private readonly recorder: PhoneAudioRecorder;

  constructor(
    private readonly root: HTMLElement,
    readonly controller: Controller,
  ) {
    this.loadTheme();
    this.watchKeys();
    this.recorder = new PhoneAudioRecorder((ms, state) => {
      this.recElapsedMs = ms;
      this.recState = state;
      if (this.tab === 'record') this.updateRecorderLiveDom();
    });
    this.controller.subscribe(() => {
      // Avoid clobbering active typing in the note editor when background sync/WS events fire.
      if (this.editingNotePath && this.controller.s.phase === 'open') {
        this.updateTopbarStatusOnly(this.controller.s);
        return;
      }
      this.render();
    });
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', (ev: MessageEvent) => {
        const msg = ev.data as { type?: string } | null;
        if (msg?.type === 'ironleaf:notification-click' && this.controller.s.activeVault?.kind === 'team') {
          this.openNotePath = null;
          this.editingNotePath = null;
          this.tab = 'channels';
          this.render();
        }
      });
    }
  }

  private revokeObjectUrls() {
    for (const url of this.objectUrls) {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    }
    this.objectUrls = [];
  }

  private loadTheme() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark' || saved === 'light' || saved === 'system') this.theme = saved;
    } catch {}
    this.applyTheme();
  }

  private setTheme(theme: ThemeChoice) {
    this.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {}
    this.applyTheme();
    this.render();
  }

  private applyTheme() {
    if (this.theme === 'system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', this.theme);
    for (const bar of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
      bar.content = DESK[this.theme === 'system' ? (bar.media.includes('dark') ? 'dark' : 'light') : this.theme];
    }
  }

  /** The keyboard takes the foot of the glass, and some phones don't say so to the page: the desk is cut to what is left. */
  private watchKeys() {
    const vv = typeof window === 'undefined' ? null : window.visualViewport;
    if (!vv) return;
    const page = document.documentElement;
    let tall = vv.height;
    let wide = vv.width;
    const fit = () => {
      if (vv.scale > 1.05) return;
      if (Math.abs(vv.width - wide) > 40) [wide, tall] = [vv.width, vv.height];
      tall = Math.max(tall, vv.height);
      page.toggleAttribute('data-keys', tall - vv.height > 120 && !!document.activeElement?.matches('input, textarea'));
      if (window.innerHeight - vv.height > 40 || vv.offsetTop > 0) {
        page.style.setProperty('--room', `${vv.height}px`);
        page.style.setProperty('--room-top', `${vv.offsetTop}px`);
      } else {
        page.style.removeProperty('--room');
        page.style.removeProperty('--room-top');
      }
    };
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
  }

  private updateRecorderLiveDom() {
    const timer = this.root.querySelector<HTMLElement>('[data-rec-timer]');
    if (timer) timer.textContent = formatElapsed(this.recElapsedMs);
  }

  private updateTopbarStatusOnly(s: Snapshot) {
    const word = this.root.querySelector<HTMLElement>('[data-sync-pill]');
    if (!word) return;
    const { label, tone } = this.syncWords(s);
    word.textContent = label;
    word.setAttribute('data-tone', tone);
  }

  async mount(): Promise<void> {
    this.render();
    await this.controller.start();
  }

  private readonly wentWrong = (err: unknown) => this.controller.say((err as Error).message);

  /** Said, and gone again by itself: for what worked. What went wrong stays until it is closed. */
  private told(words: string) {
    this.controller.say(words);
    setTimeout(() => {
      if (this.controller.s.notice === words) this.controller.say('');
    }, 5000);
  }

  private startEditing(note: NoteRec) {
    if (this.controller.s.readOnly) return;
    const parts = splitFrontmatter(note.text);
    this.editingNotePath = note.path;
    this.editFrontmatter = parts.frontmatter;
    this.editFieldCount = parts.fieldCount;
    this.editDraft = parts.body;
    this.editOriginal = parts.body;
    this.editSaving = false;
    this.render();
    // It opens at its first line, as a page does; the line at the foot is there for adding to its end.
    const ta = this.root.querySelector<HTMLTextAreaElement>('[data-note-editor]');
    ta?.focus({ preventScroll: true });
    ta?.setSelectionRange(0, 0);
    if (ta) ta.scrollTop = 0;
  }

  private stopEditing() {
    this.editingNotePath = null;
    this.editDraft = '';
    this.editOriginal = '';
    this.editFrontmatter = '';
    this.editFieldCount = 0;
  }

  private cancelEditing() {
    if (this.editDraft !== this.editOriginal) {
      if (typeof confirm !== 'undefined' && !confirm('Leave without saving? What you changed in this note goes.')) return;
    }
    this.stopEditing();
    this.render();
  }

  private async saveEditing() {
    const path = this.editingNotePath;
    if (!path || this.editSaving) return;
    this.editSaving = true;
    const fullText = joinFrontmatter(this.editFrontmatter, this.editDraft);
    try {
      await this.controller.saveNote(path, fullText);
      this.stopEditing();
      this.told(this.controller.s.online ? 'Saved.' : 'Saved on this phone. It goes to your other devices when you’re back online.');
    } catch (err) {
      this.wentWrong(err);
    } finally {
      this.editSaving = false;
      this.render();
    }
  }

  private openNote(path: string) {
    this.openNotePath = path;
    this.starting = null;
    this.line = '';
    this.render();
  }

  private openWikilink(target: string) {
    const match = resolveWikilinkTarget(target, this.controller.s.notes);
    if (!match) {
      this.controller.say(/\.(?:view\.json|canvas|nvdraw)$/i.test(target) ? 'That opens in Ironleaf on your PC.' : `There’s no note called ${named(target.split('/').pop()!)} in this vault.`);
      return;
    }
    this.editingNotePath = null;
    this.tab = 'notes';
    this.openNote(match);
  }

  private filterByTag(tag: string) {
    this.openNotePath = null;
    this.editingNotePath = null;
    this.tab = 'notes';
    this.searchQuery = `#${tag}`;
    this.render();
  }

  private goTo(tab: TabId) {
    if (this.tab === tab && !this.openNotePath) this.scrolls.delete(tab);
    this.openNotePath = null;
    this.editingNotePath = null;
    this.starting = null;
    this.line = '';
    this.tab = tab;
    this.shown = this.shown === tab ? '' : this.shown;
    this.render();
  }

  /** Which page is up, so the next drawing knows whether it is the same one. */
  private where(s: Snapshot): string {
    if (this.editingNotePath) return `edit ${this.editingNotePath}`;
    if (this.starting) return 'start';
    if (this.openNotePath) return `note ${this.openNotePath}`;
    if (this.tab === 'channels' && s.channels.activeChannelId) return `channel ${s.channels.activeChannelId}`;
    return this.tab;
  }

  render(): void {
    const activeEl = typeof document !== 'undefined' ? (document.activeElement as HTMLInputElement | HTMLTextAreaElement | null) : null;
    const focusId = activeEl?.getAttribute?.('data-focus-id') ?? null;
    const selStart = focusId && typeof activeEl?.selectionStart === 'number' ? activeEl.selectionStart : null;
    const selEnd = focusId && typeof activeEl?.selectionEnd === 'number' ? activeEl.selectionEnd : null;
    const was = this.root.querySelector<HTMLElement>('.main');
    const before = was ? { top: was.scrollTop, under: was.scrollHeight - was.scrollTop, atEnd: was.scrollHeight - was.scrollTop - was.clientHeight < 48 } : null;
    if (before && this.shown) this.scrolls.set(this.shown, before.top);

    this.revokeObjectUrls();
    const s = this.controller.s;
    this.root.textContent = '';

    if (s.phase !== 'open') {
      this.editingNotePath = null;
      this.starting = null;
      this.shown = '';
      this.root.append(this.renderAuthPhase(s));
      return;
    }

    // Hide Channels tab automatically if user switched into a Personal Vault.
    if (this.tab === 'channels' && s.activeVault?.kind !== 'team') {
      this.tab = 'today';
    }
    if (s.readOnly) {
      this.editingNotePath = null;
      this.starting = null;
    }
    if (this.editingNotePath && !s.notes.some((n) => n.path === this.editingNotePath)) this.editingNotePath = null;
    if (this.openNotePath && !s.notes.some((n) => n.path === this.openNotePath)) this.openNotePath = null;

    const main = el('main', { className: 'main' }, [this.renderPage(s)]);
    this.root.append(el('div', { className: 'shell' }, [this.renderTopbar(s), main, this.renderFoot(s)]));

    const here = this.where(s);
    const same = here === this.shown;
    if (here.startsWith('channel ')) {
      // A channel opens at its newest message and stays there; older ones loaded in above leave you where you were.
      const first = (s.channels.messagesByChannel[s.channels.activeChannelId!] ?? [])[0]?.id ?? null;
      if (!same || !before || before.atEnd) main.scrollTop = main.scrollHeight;
      else main.scrollTop = first === this.firstMessage ? before.top : main.scrollHeight - before.under;
      this.firstMessage = first;
    } else {
      main.scrollTop = this.scrolls.get(here) ?? 0;
    }
    this.shown = here;

    if (focusId) {
      const nextEl = this.root.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[data-focus-id="${focusId}"]`);
      if (nextEl && !nextEl.disabled) {
        nextEl.focus({ preventScroll: true });
        if (selStart !== null && selEnd !== null) {
          try {
            nextEl.setSelectionRange(selStart, selEnd);
          } catch {}
        }
      }
    }
  }

  // ---- The door: signing in, choosing a vault, unlocking ------------------------------------------------------------

  private renderAuthPhase(s: Snapshot): HTMLElement {
    const sheet = el('main', { className: 'sheet' });
    const words = (title: string, lede = '') => {
      sheet.append(el('h1', { className: 'title', text: title }));
      if (lede) sheet.append(el('p', { className: 'lede', text: lede }));
      if (s.problem && s.phase !== 'upgrade') sheet.append(el('div', { className: 'slip', attrs: { 'data-tone': 'bad', role: 'alert' } }, [el('span', { text: s.problem })]));
    };
    const door = (children: Child[]) => sheet.append(el('div', { className: 'door-in' }, children));

    if (s.phase === 'loading') {
      words('Ironleaf', 'Opening your notes.');
    } else if (s.phase === 'no-config') {
      words('Ironleaf', 'This copy of the phone page isn’t set up for signing in yet. Whoever runs it fills in data-issuer and data-client on its ironleaf-signin line.');
    } else if (s.phase === 'upgrade') {
      words('Your notes on your phone', s.problem || 'Reading your notes here needs a paid plan, because they travel through Ironleaf Sync.');
      sheet.append(el('p', { className: 'lede', text: 'On the free plan you can still send notes and photos to your PC over your home Wi-Fi: open Ironleaf on the PC and choose Capture from your phone.' }));
      door([btn('Check my plan again', () => this.controller.retryChoices(), 'main', { 'data-wide': '1' }), btn('Sign out', () => void this.controller.forget(), 'quiet', { 'data-wide': '1' })]);
    } else if (s.phase === 'signin') {
      words('Ironleaf', 'Your notes, tasks and team channels, on your phone. They’re locked before they leave your PC, and only your own devices can open them.');
      door([btn('Sign in with Kaitiaki ID', () => void this.controller.signIn(), 'main', { 'data-wide': '1' })]);
    } else if (s.phase === 'pick') {
      words('Which notes?', s.choices.length ? 'Your own vault, and the spaces you share with a team.' : 'Nothing is synced to this account yet. Turn on Ironleaf Sync on your PC, then look again.');
      if (s.choices.length) sheet.append(el('div', { className: 'part-in' }, s.choices.map((c) => this.renderSpaceItem(c, false, () => this.controller.choose(c)))));
      door([btn('Look again', () => this.controller.retryChoices(), s.choices.length ? '' : 'main', { 'data-wide': '1' })]);
    } else {
      // phase === 'join' | 'locked'
      const isLocked = s.phase === 'locked';
      words(isLocked ? 'Unlock your notes' : `Open ${s.choice?.name ?? 'your vault'}`, 'Use your sync passphrase, or your 52-character recovery key. It stays on this phone.');
      const form = el('form', {
        className: 'door-in',
        on: {
          submit: (ev) => {
            ev.preventDefault();
            const input = form.querySelector<HTMLInputElement>('input[name="secret"]');
            const val = input?.value.trim() ?? '';
            if (!val) return;
            if (isLocked) void this.controller.unlock(val);
            else void this.controller.join(val);
          },
        },
      });
      const secret = el('input', {
        className: 'box',
        attrs: { name: 'secret', type: 'password', autocomplete: 'current-password', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'go', required: 'true', 'data-focus-id': 'secret' },
      });
      secret.disabled = s.unlocking !== null;
      form.append(el('label', { className: 'field' }, [el('span', { text: 'Passphrase or recovery key' }), secret]));
      if (s.unlocking !== null) {
        const part = Math.max(0, Math.min(1, s.unlocking));
        const fill = el('i');
        fill.style.width = `${Math.round(part * 100)}%`;
        form.append(el('div', { className: 'meter', attrs: { role: 'progressbar', 'aria-label': 'Opening your notes', 'aria-valuenow': String(Math.round(part * 100)) } }, [fill]));
      }
      const open = btn(s.unlocking !== null ? 'Opening, this takes a moment' : isLocked ? 'Unlock' : 'Open', () => {}, 'main', { type: 'submit', 'data-wide': '1' });
      open.disabled = s.unlocking !== null;
      form.append(open);
      if (s.choices.length > 1) form.append(btn('Choose other notes', () => void this.controller.loadChoices(), 'quiet', { 'data-wide': '1' }));
      sheet.append(form);
    }
    return el('div', { className: 'door' }, [el('div', { className: 'door-mark' }, [brandMark(112)]), sheet]);
  }

  // ---- The band over the sheet --------------------------------------------------------------------------------------

  private syncWords(s: Snapshot): { label: string; tone: 'ok' | 'wait' | 'bad' } {
    if (s.status === 'signed-out') return { label: 'Sign in again', tone: 'bad' };
    if (s.status === 'syncing') return { label: 'Syncing', tone: 'ok' };
    if (s.status === 'offline' || !s.online) return { label: s.waiting ? `Offline, ${s.waiting} to send` : 'Offline', tone: 'wait' };
    if (s.status === 'problem') return { label: 'Couldn’t sync', tone: 'bad' };
    return s.waiting ? { label: `${s.waiting} to send`, tone: 'wait' } : { label: 'Synced', tone: 'ok' };
  }

  private renderTopbar(s: Snapshot): HTMLElement {
    const { label, tone } = this.syncWords(s);
    return el('header', { className: 'band' }, [
      brandMark(24),
      el('div', { className: 'band-name' }, [s.activeVault?.name ?? 'Ironleaf', s.readOnly && el('small', { text: 'read only' })]),
      el('button', {
        className: 'sync',
        text: label,
        attrs: { type: 'button', 'data-tone': tone, 'data-sync-pill': '1', title: 'Sync now' },
        on: { click: () => void (this.controller.s.status === 'signed-out' ? this.controller.signIn() : this.controller.syncNow()) },
      }),
    ]);
  }

  private renderPage(s: Snapshot): HTMLElement {
    const at = (path: string | null) => (path ? s.notes.find((n) => n.path === path) : undefined);
    const editing = at(this.editingNotePath);
    if (editing) return this.renderNoteEditor(editing);
    if (this.starting) return this.renderStart(this.starting);
    const open = at(this.openNotePath);
    if (open) return this.renderNoteReader(open, s);
    if (this.tab === 'tasks') return this.renderTasksTab(s);
    if (this.tab === 'notes') return this.renderNotesTab(s);
    if (this.tab === 'channels') return this.renderChannelsTab(s);
    if (this.tab === 'record') return this.renderRecordTab(s);
    if (this.tab === 'vault') return this.renderVaultTab(s);
    return this.renderTodayTab(s);
  }

  /** A part of a page: its name over a rule, how many, and one thing to do with it. */
  private part(name: string, many: string, children: Child[], act?: HTMLElement | false): HTMLElement {
    return el('section', { className: 'part' }, [
      el('div', { className: 'part-top' }, [el('h2', { text: name }), el('small', { text: many }), act]),
      ...children,
    ]);
  }

  // ---- Today --------------------------------------------------------------------------------------------------------

  private renderTodayTab(s: Snapshot): HTMLElement {
    const late = s.due.filter((t) => t.due! < s.today);
    const now = s.due.filter((t) => t.due === s.today);
    const time = `${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}`;
    const next = s.meetings.find((m) => m.time && m.time >= time);
    const say = el('p', { className: 'lede' });
    if (late.length) say.append(el('span', { className: 'late', text: `${count(late.length, 'task is', 'tasks are')} late` }), now.length ? ` and ${count(now.length, 'is', 'are')} for today. ` : ', and nothing else is due today. ');
    else say.append(now.length ? `${count(now.length, 'task is', 'tasks are')} for today. ` : 'Nothing is due today. ');
    if (next) say.append(`Next is ${named(next.title)} at ${clock(next.time)}.`);

    const sheet = el('section', { className: 'sheet' }, [el('h1', { className: 'title', text: dayTitle(s.today) }), say]);
    const most = 12;
    const shownLate = late.slice(0, most);
    const shownNow = now.slice(0, most - shownLate.length);
    if (shownLate.length) sheet.append(this.part('Late', String(late.length), shownLate.map((t) => this.renderTaskRow(t, s))));
    if (shownNow.length) sheet.append(this.part('Today', String(now.length), shownNow.map((t) => this.renderTaskRow(t, s, false))));
    if (s.due.length > shownLate.length + shownNow.length) sheet.append(btn(`All ${s.due.length} of them`, () => this.goTo('tasks'), 'quiet'));

    if (s.meetings.length) {
      sheet.append(
        this.part(
          'Meetings',
          String(s.meetings.length),
          s.meetings.map((m) =>
            el('button', { className: 'row', attrs: { type: 'button' }, on: { click: () => this.openNote(m.path) } }, [
              el('span', { className: 'row-time', text: m.time ? clock(m.time) : 'any time' }),
              el('span', { className: 'row-main' }, [el('b', { text: named(m.title) }), m.recordedOnPhone && el('span', { className: 'facts', text: 'Recorded on this phone' })]),
            ]),
          ),
        ),
      );
    }

    const note = s.dailyNote;
    if (note) {
      // The start of the day's page, with its lines where they stand in the note, so a tick here ticks there.
      const head = splitFrontmatter(note.text).frontmatterLines;
      const lines = note.text.split('\n');
      const look = renderMarkdown(lines.slice(0, head + 16).join('\n'), { ...this.reading(note, s), compact: true });
      look.classList.add('day-note');
      if (look.firstElementChild?.tagName === 'H1') look.firstElementChild.remove();
      sheet.append(this.part('Today’s note', '', [look.childNodes.length ? look : el('p', { className: 'none', text: 'Nothing in it yet.' })], btn('Open', () => this.openNote(note.path), 'quiet')));
    } else {
      sheet.append(this.part('Today’s note', '', [el('p', { className: 'none', text: s.readOnly ? 'Nobody has started a page for today.' : 'Nothing written today yet. Write a line at the foot and it starts the page.' })]));
    }
    return sheet;
  }

  private renderTaskRow(t: VaultTask, s: Snapshot, withDay = true): HTMLElement {
    const { title, owner } = splitLineIdentity(t.words);
    const words = plainLine(owner ? title : t.words) || t.words;
    const tick = el(
      'button',
      {
        className: 'tick',
        attrs: { type: 'button', role: 'checkbox', 'aria-checked': String(t.done), 'aria-label': words },
        on: {
          click: () => {
            if (s.readOnly) return;
            void this.controller.tick(t, !t.done).catch(this.wentWrong);
          },
        },
      },
      [t.done && penStroke()],
    );
    tick.disabled = s.readOnly;
    const day = withDay && t.due ? dueDay(t.due, s.today) : null;
    const facts = el('span', { className: 'facts' });
    if (day) facts.append(el('span', { className: day.late && !t.done ? 'late' : '', text: day.late && t.done ? whenWords(dayOf(t.due!), s.today) : day.words }), ', ');
    facts.append([owner && plainLine(owner), named(t.title)].filter(Boolean).join(', '));
    return el('div', { className: 'row', attrs: { 'data-task': '1', ...(t.done ? { 'data-done': '1' } : {}) } }, [
      tick,
      el('button', { className: 'row-main', attrs: { type: 'button' }, on: { click: () => this.openNote(t.path) } }, [el('b', { text: words }), facts]),
    ]);
  }

  // ---- Tasks --------------------------------------------------------------------------------------------------------

  private renderTasksTab(s: Snapshot): HTMLElement {
    const open = s.tasks.filter((t) => !t.done);
    const late = open.filter((t) => t.due && t.due < s.today).length;
    const lede = el('p', { className: 'lede', text: open.length ? `${count(open.length, 'task')} to do` : 'Nothing to do.' });
    if (open.length) lede.append(late ? ', ' : '.', late ? el('span', { className: 'late', text: `${late} of them late` }) : '', late ? '.' : '');
    const kinds: [TaskFilter, string][] = [
      ['open', 'To do'],
      ['due', 'With a day'],
      ['done', 'Done'],
      ['all', 'All'],
    ];
    const sheet = el('section', { className: 'sheet' }, [
      el('h1', { className: 'title', text: 'Tasks' }),
      lede,
      el(
        'div',
        { className: 'one', attrs: { role: 'group', 'aria-label': 'Which tasks' } },
        kinds.map(([id, label]) =>
          el('button', {
            text: label,
            attrs: { type: 'button', 'aria-pressed': String(this.taskFilter === id) },
            on: {
              click: () => {
                this.taskFilter = id;
                this.render();
              },
            },
          }),
        ),
      ),
    ]);

    const wanted = s.tasks.filter((t) => {
      if (this.taskFilter === 'open') return !t.done;
      if (this.taskFilter === 'due') return !t.done && !!t.due;
      if (this.taskFilter === 'done') return t.done;
      return true;
    });
    if (!wanted.length) {
      const none = { open: 'Every task is done.', due: 'No task has a day on it.', done: 'Nothing is ticked off yet.', all: 'No tasks yet. Write one at the foot.' };
      sheet.append(el('p', { className: 'none', text: none[this.taskFilter] }));
      return sheet;
    }

    const tomorrow = addDays(s.today, 1);
    const week = addDays(s.today, 7);
    const when = (t: VaultTask) => (t.done ? 'Done' : !t.due ? 'No day' : t.due < s.today ? 'Late' : t.due === s.today ? 'Today' : t.due === tomorrow ? 'Tomorrow' : t.due <= week ? 'In the next week' : 'Later');
    const groups = new Map<string, VaultTask[]>(['Late', 'Today', 'Tomorrow', 'In the next week', 'Later', 'No day', 'Done'].map((k) => [k, []]));
    for (const t of wanted) groups.get(when(t))!.push(t);
    let left = 120;
    for (const [name, tasks] of groups) {
      if (!tasks.length || left <= 0) continue;
      if (name !== 'No day' && name !== 'Done') tasks.sort((a, b) => (a.due ?? '').localeCompare(b.due ?? ''));
      sheet.append(this.part(name, String(tasks.length), tasks.slice(0, left).map((t) => this.renderTaskRow(t, s, name !== 'Today' && name !== 'Tomorrow'))));
      left -= tasks.length;
    }
    if (wanted.length > 120) sheet.append(el('p', { className: 'none', text: `These are the first 120 of ${wanted.length}. Find the rest by their note.` }));
    return sheet;
  }

  // ---- Notes --------------------------------------------------------------------------------------------------------

  private renderNotesTab(s: Snapshot): HTMLElement {
    const listHost = el('div', { className: 'part', attrs: { 'data-notes-list': '1' } });
    this.fillNoteList(listHost, s);
    return el('section', { className: 'sheet' }, [
      el('div', { className: 'top' }, [
        el('h1', { className: 'title', text: 'Notes' }),
        !s.readOnly && btn('New note', () => this.start(''), 'main'),
      ]),
      listHost,
    ]);
  }

  private start(title: string) {
    this.starting = { title, body: '' };
    this.openNotePath = null;
    this.line = '';
    this.searchQuery = '';
    this.render();
    this.root.querySelector<HTMLElement>(title ? '[data-focus-id="start-body"]' : '[data-focus-id="start-name"]')?.focus();
  }

  private renderNoteListOnly(s: Snapshot) {
    const listHost = this.root.querySelector<HTMLElement>('[data-notes-list]');
    if (!listHost) return;
    listHost.textContent = '';
    this.fillNoteList(listHost, s);
  }

  private fillNoteList(listHost: HTMLElement, s: Snapshot) {
    const looking = this.searchQuery.trim();
    const hits = search(s.notes, looking);
    listHost.append(
      el('div', { className: 'part-top' }, [
        el('h2', { text: looking ? `With “${looking}”` : 'Newest first' }),
        el('small', { text: hits.length ? count(hits.length, 'note') : '' }),
      ]),
    );
    if (!hits.length) {
      listHost.append(el('p', { className: 'none', text: looking ? 'No note has those words in it.' : 'No notes here yet. They come across the first time your PC syncs.' }));
      return;
    }
    hits.slice(0, 80).forEach((n, i) => {
      const says = saysOf(n);
      const place = folderOf(n.path);
      listHost.append(
        el('button', { className: 'row', attrs: { type: 'button', ...(looking && i === 0 ? { 'data-on': '1' } : {}) }, on: { click: () => this.openNote(n.path) } }, [
          el('span', { className: 'row-main' }, [
            el('b', { text: named(n.title) }),
            says && el('p', { text: says }),
            el('span', { className: 'facts', text: [place, n.pending ? 'waiting to send' : whenWords(new Date(n.mtime), s.today)].filter(Boolean).join(', ') }),
          ]),
        ]),
      );
    });
    if (hits.length > 80) listHost.append(el('p', { className: 'none', text: `These are the first 80. Look for a word at the foot to find the rest.` }));
  }

  /** The sections pressed open or shut in the note being read. */
  private folds: { path: string; open: Map<number, boolean> } = { path: '', open: new Map() };

  /** How a note is read: its boxes tick, its links open, its pictures come from this vault. */
  private reading(note: NoteRec, s: Snapshot): RenderMarkdownOptions {
    if (this.folds.path !== note.path) this.folds = { path: note.path, open: new Map() };
    return {
      readOnly: s.readOnly,
      facts: note.props,
      folds: this.folds.open,
      onToggleTask: (ev) => {
        if (s.readOnly) return;
        void this.controller.toggleNoteCheckbox(note.path, ev.line, ev.text, ev.done).catch(this.wentWrong);
      },
      onOpenWikilink: (target) => this.openWikilink(target),
      onTagClick: (tag) => this.filterByTag(tag),
      resolveImage: async (ref, fetchIfMissing) => {
        const res = await this.controller.resolveVaultImage(note.path, ref, fetchIfMissing);
        if (!res) return null;
        const url = URL.createObjectURL(new Blob([res.bytes], { type: res.mime }));
        this.objectUrls.push(url);
        return { url };
      },
    };
  }

  private renderNoteReader(note: NoteRec, s: Snapshot): HTMLElement {
    const rendered = renderMarkdown(note.text, this.reading(note, s));
    const name = named(note.title);
    // Many notes open with their own name, and it is over them already.
    const first = rendered.firstElementChild;
    if (first?.tagName === 'H1' && rendered.childElementCount > 1 && ([note.title, name].includes(first.textContent ?? '') || /^\d{4}-\d{2}-\d{2}$/.test(note.title))) first.remove();
    const changed = whenWords(new Date(note.mtime), s.today);
    return el('article', { className: 'sheet' }, [
      el('header', { className: 'note-top' }, [
        el('h1', { className: 'title', text: name }),
        el('p', { className: 'facts', text: [folderOf(note.path), note.pending ? 'waiting to send' : /^\d/.test(changed) ? `changed at ${changed}` : `changed ${changed}`].filter(Boolean).join(', ') }),
      ]),
      rendered,
    ]);
  }

  private renderNoteEditor(note: NoteRec): HTMLElement {
    const textarea = el('textarea', {
      className: 'write',
      attrs: { 'data-note-editor': '1', 'aria-label': `The words of ${named(note.title)}`, placeholder: 'Write here' },
      on: {
        input: (ev) => {
          this.editDraft = (ev.target as HTMLTextAreaElement).value;
        },
      },
    });
    textarea.value = this.editDraft;
    return el('section', { className: 'sheet', attrs: { 'data-write': '1' } }, [
      el('header', { className: 'note-top' }, [el('h1', { className: 'title', text: named(note.title) })]),
      this.editFrontmatter &&
        el('details', { className: 'kept' }, [
          el('summary', { text: `${count(this.editFieldCount, 'fact')} about this note, kept as ${this.editFieldCount === 1 ? 'it is' : 'they are'}` }),
          el('pre', { text: this.editFrontmatter.trim() }),
        ]),
      textarea,
    ]);
  }

  private renderStart(draft: { title: string; body: string }): HTMLElement {
    const name = el('input', {
      className: 'write-name',
      attrs: { type: 'text', placeholder: 'Name', 'aria-label': 'Name of the note', 'data-focus-id': 'start-name', autocomplete: 'off', enterkeyhint: 'next' },
      on: { input: () => void (draft.title = name.value) },
    });
    name.value = draft.title;
    const body = el('textarea', {
      className: 'write',
      attrs: { placeholder: 'Write here', 'aria-label': 'Words of the note', 'data-focus-id': 'start-body' },
      on: { input: () => void (draft.body = body.value) },
    });
    body.value = draft.body;
    return el('section', { className: 'sheet', attrs: { 'data-write': '1' } }, [
      el('h1', { className: 'vh', text: 'New note' }),
      name,
      el('p', { className: 'facts', text: 'Without a name, it’s added to your Inbox.' }),
      body,
    ]);
  }

  private saveStart() {
    const draft = this.starting;
    if (!draft) return;
    const title = draft.title.trim();
    const body = draft.body.trim();
    if (!title && !body) return;
    void this.controller
      .captureNote({ title, body })
      .then((p) => {
        this.starting = null;
        this.told(title ? 'Saved.' : 'Added to your Inbox.');
        this.openNote(p);
      })
      .catch(this.wentWrong);
  }

  // ---- Channels -----------------------------------------------------------------------------------------------------

  private renderChannelsTab(s: Snapshot): HTMLElement {
    const ch = s.channels;
    const active = ch.activeChannelId ? ch.channels.find((c) => c.id === ch.activeChannelId) : undefined;
    if (active) return this.renderActiveChannel(active, s);

    const live =
      ch.wsState === 'connected'
        ? ch.onlineCount > 1 ? `${ch.onlineCount} of you are here now.` : 'New messages come in as they’re written.'
        : ch.wsState === 'connecting'
          ? 'Connecting.'
          : ch.offlineCache ? 'You’re offline. These are the messages kept on this phone.' : 'Not connected.';
    return el('section', { className: 'sheet' }, [
      el('div', { className: 'top' }, [el('h1', { className: 'title', text: 'Channels' }), btn(ch.loading ? 'Looking' : 'Look again', () => void this.controller.refreshChannels())]),
      el('p', { className: 'lede', text: `${s.activeVault?.team?.name ? `${s.activeVault.team.name}. ` : ''}${live}` }),
      ch.error && el('div', { className: 'part-in' }, [el('div', { className: 'slip', attrs: { 'data-tone': 'bad', role: 'alert' } }, [el('span', { text: ch.error })])]),
      el(
        'div',
        { className: 'part' },
        ch.channels.length
          ? ch.channels.map((c) =>
              el(
                'button',
                {
                  className: 'row',
                  attrs: { type: 'button' },
                  on: {
                    click: () => {
                      this.channelReplyTo = null;
                      this.reactingTo = null;
                      void this.controller.openChannel(c.id);
                    },
                  },
                },
                [
                  el('span', { className: 'row-main' }, [el('b', { text: channelName(c) }), c.topic && el('p', { text: c.topic })]),
                  c.unreadCount > 0 && el('span', { className: 'row-aside', attrs: { 'data-tone': 'here' }, text: `${c.unreadCount} new` }),
                ],
              ),
            )
          : [el('p', { className: 'none', text: ch.loading ? 'Looking for your channels.' : 'No channels yet. Start one in Ironleaf on your PC.' })],
      ),
    ]);
  }

  private renderActiveChannel(channel: TeamChannel, s: Snapshot): HTMLElement {
    const ch = s.channels;
    const messages = ch.messagesByChannel[channel.id] ?? [];
    return el('section', { className: 'sheet' }, [
      el('h1', { className: 'title', text: channelName(channel) }),
      channel.topic && el('p', { className: 'lede', text: channel.topic }),
      ch.offlineCache && el('p', { className: 'facts', text: 'You’re offline. These are the messages kept on this phone.' }),
      el('div', { className: 'part' }, [
        Boolean(ch.hasMoreByChannel[channel.id]) && btn('Earlier messages', () => void this.controller.loadMoreChannelMessages(channel.id), '', { 'data-wide': '1' }),
        ...(messages.length
          ? messages.map((m) => this.renderChannelMessage(channel.id, m, messages, s))
          : [el('p', { className: 'none', text: ch.loading ? 'Opening the messages.' : 'Nobody has written here yet.' })]),
      ]),
    ]);
  }

  private renderChannelMessage(channelId: string, msg: DecryptedChannelMessage, all: DecryptedChannelMessage[], s: Snapshot): HTMLElement {
    const parent = msg.parentId ? all.find((m) => m.id === msg.parentId) : undefined;
    const card = el('article', { className: 'msg' }, [
      el('div', { className: 'msg-top' }, [
        el('b', { text: msg.senderName }),
        el('span', { className: 'facts', text: [msg.pinned && 'pinned', whenWords(new Date(msg.createdAt), s.today, true)].filter(Boolean).join(', ') }),
      ]),
      Boolean(msg.parentId) && el('p', { className: 'facts msg-to', text: parent ? `answering ${parent.senderName}: ${cut(sayWords(parent.body.replace(/\s+/g, ' ')), 60)}` : 'answering an earlier message' }),
    ]);

    if (msg.deletedAt) {
      card.append(el('p', { className: 'msg-gone', text: 'Taken back by whoever wrote it.' }));
      return card;
    }
    if (msg.decryptError) card.append(el('p', { className: 'msg-gone', text: msg.body }));
    else {
      card.append(
        renderMarkdown(msg.body, {
          preserveFrontmatter: true,
          compact: true,
          readOnly: true,
          onOpenWikilink: (target) => this.openWikilink(target),
          onTagClick: (tag) => this.filterByTag(tag),
        }),
      );
    }

    // People who can only read see the reactions, and nothing to press.
    const canWrite = !s.readOnly;
    if (!msg.reactions.length && !canWrite) return card;
    const face = (emoji: string, n = 0, mine = false) => {
      const inside = [el('span', { text: emoji }), n > 0 && el('span', { text: String(n) })];
      if (!canWrite) return el('span', { className: 'react' }, inside);
      return el(
        'button',
        {
          className: 'react',
          attrs: { type: 'button', 'aria-pressed': String(mine), 'aria-label': n ? `${emoji}, ${count(n, 'person', 'people')}` : `React with ${emoji}` },
          on: {
            click: () => {
              this.reactingTo = null;
              void this.controller.toggleChannelReaction(channelId, msg.id, emoji).catch(this.wentWrong);
            },
          },
        },
        inside,
      );
    };
    const acts = el('div', { className: 'msg-acts' });
    if (canWrite && !msg.parentId) {
      acts.append(
        btn(
          msg.replyCount > 0 ? `Reply, ${msg.replyCount} so far` : 'Reply',
          () => {
            this.channelReplyTo = { id: msg.id, senderName: msg.senderName, preview: cut(sayWords(msg.body.replace(/\s+/g, ' ')), 60) };
            this.render();
            this.root.querySelector<HTMLElement>('[data-focus-id="channel-draft"]')?.focus();
          },
          'quiet',
        ),
      );
    }
    if (canWrite) {
      const choosing = this.reactingTo === msg.id;
      acts.append(
        btn(
          choosing ? 'Close' : 'React',
          () => {
            this.reactingTo = choosing ? null : msg.id;
            this.render();
          },
          'quiet',
          { 'aria-expanded': String(choosing) },
        ),
      );
    }
    acts.append(...msg.reactions.map((r) => face(r.emoji, r.count, r.mine)));
    if (canWrite && this.reactingTo === msg.id) acts.append(...QUICK_REACTIONS.filter((e) => !msg.reactions.some((r) => r.emoji === e)).map((e) => face(e)));
    card.append(acts);
    return card;
  }

  // ---- Record -------------------------------------------------------------------------------------------------------

  private renderRecordTab(s: Snapshot): HTMLElement {
    const going = this.recState !== 'idle';
    const title = el('input', {
      className: 'box',
      attrs: { type: 'text', 'data-focus-id': 'rec-title', autocomplete: 'off', enterkeyhint: 'done' },
      on: { input: () => void (this.recTitle = title.value) },
    });
    title.value = this.recTitle;
    title.disabled = s.readOnly || this.recSaving;
    const says = this.recSaving
      ? 'Putting it away.'
      : this.recState === 'recording'
        ? 'Recording. Keep this page open; it works without a connection.'
        : this.recState === 'paused'
          ? 'Paused.'
          : s.readOnly
            ? 'You can only read this space. Open your own vault to record a meeting.'
            : 'Put the phone on the table and press Start. Your PC writes the meeting up, with its tasks, the next time both have synced.';
    const sheet = el('section', { className: 'sheet' }, [
      el('h1', { className: 'title', text: 'Record a meeting' }),
      el('p', { className: 'lede', text: says }),
      this.recError && el('div', { className: 'part-in' }, [el('div', { className: 'slip', attrs: { 'data-tone': 'bad', role: 'alert' } }, [el('span', { text: this.recError })])]),
      going && el('div', { className: 'timer', text: formatElapsed(this.recElapsedMs), attrs: { 'data-rec-timer': '1', role: 'timer', ...(this.recState === 'recording' ? { 'data-live': '1' } : {}) } }),
      !s.readOnly && el('div', { className: 'part' }, [el('label', { className: 'field' }, [el('span', { text: 'Name it, if you like' }), title])]),
      going &&
        !this.recSaving &&
        el('div', { className: 'part-in' }, [
          btn(
            'Throw this recording away',
            () => {
              if (typeof confirm !== 'undefined' && !confirm('Throw this recording away? It can’t be brought back.')) return;
              this.recorder.cancel();
              this.recElapsedMs = 0;
              this.recState = 'idle';
              this.render();
            },
            'danger',
          ),
        ]),
    ]);

    const list = s.recordings.slice(0, 20);
    sheet.append(
      this.part(
        'Recorded on this phone',
        s.recordings.length ? String(s.recordings.length) : '',
        list.length
          ? list.map((r) =>
              el('button', { className: 'row', attrs: { type: 'button' }, on: { click: () => this.openNote(r.note) } }, [
                el('span', { className: 'row-main' }, [
                  el('b', { text: named(r.title) }),
                  el('span', {
                    className: 'facts',
                    text: `${dayTitle(r.date)}, ${count(Math.max(1, Math.round(r.ms / 60_000)), 'minute')}, ${r.pending ? 'waiting to send' : r.state === 'done' ? 'written up' : r.state === 'writing' ? 'your PC is writing it up' : 'waiting for your PC'}`,
                  }),
                ]),
              ]),
            )
          : [el('p', { className: 'none', text: 'Nothing yet.' })],
      ),
    );
    return sheet;
  }

  private async startRecording() {
    this.recError = '';
    try {
      await this.recorder.start();
      this.render();
    } catch (err) {
      this.recError = (err as Error).message;
      this.render();
    }
  }

  private async stopAndQueueRecording() {
    this.recError = '';
    this.recSaving = true;
    this.render();
    try {
      const audio = await this.recorder.stop();
      await this.controller.recordMeeting({
        title: this.recTitle.trim() || undefined,
        began: audio.began,
        ms: audio.ms,
        mime: audio.mime,
        bytes: audio.bytes,
      });
      this.recTitle = '';
    } catch (err) {
      this.recError = (err as Error).message;
    } finally {
      this.recSaving = false;
      this.recElapsedMs = 0;
      this.recState = 'idle';
      this.render();
    }
  }

  // ---- The vault's own page -----------------------------------------------------------------------------------------

  private renderVaultTab(s: Snapshot): HTMLElement {
    const synced = s.lastSync ? `Synced ${/^\d/.test(whenWords(new Date(s.lastSync), s.today)) ? 'at ' : ''}${whenWords(new Date(s.lastSync), s.today)}` : 'Not synced yet';
    const sheet = el('section', { className: 'sheet' }, [
      el('h1', { className: 'title', text: s.activeVault?.name ?? 'Your vault' }),
      el('p', { className: 'lede', text: `${count(s.notes.length, 'note')}. ${synced}, ${s.waiting ? `with ${count(s.waiting, 'change')} still to send` : 'with nothing waiting to send'}.` }),
      el('div', { className: 'part-in' }, [
        s.status === 'signed-out' ? btn('Sign in again', () => void this.controller.signIn(), 'main', { 'data-wide': '1' }) : btn(s.status === 'syncing' ? 'Syncing' : 'Sync now', () => void this.controller.syncNow()),
      ]),
    ]);

    sheet.append(
      this.part(
        'Your spaces',
        '',
        s.choices.length
          ? s.choices.map((c) => this.renderSpaceItem(c, s.activeVault?.id === c.id, () => void this.controller.selectVault(c)))
          : [el('p', { className: 'none', text: 'Look again while you’re online to see the spaces you share.' })],
        btn('Look again', () => void this.controller.refreshChoices(), 'quiet'),
      ),
    );

    // Alerts are part of the paid plans: the server says whether they are there to turn on.
    if (s.push.available) {
      const toggle = el('button', {
        className: 'switch',
        attrs: { type: 'button', role: 'switch', 'aria-checked': String(s.push.enabled), 'aria-label': 'Tell me when someone mentions me' },
        on: { click: () => void this.controller.setPushEnabled(!s.push.enabled) },
      });
      toggle.disabled = s.push.busy || !s.push.supported;
      sheet.append(
        this.part('Alerts', '', [
          el('div', { className: 'set' }, [
            el('div', {}, [
              el('b', { text: 'Tell me when someone mentions me' }),
              el('p', { className: 'said', text: !s.push.supported ? 'Add Ironleaf to your home screen first; alerts come to the app, not the browser page.' : s.push.enabled ? 'On for this phone.' : 'This phone only.' }),
            ]),
            toggle,
          ]),
          s.push.error && el('div', { className: 'slip', attrs: { 'data-tone': 'bad', role: 'alert' } }, [el('span', { text: s.push.error })]),
        ]),
      );
    }

    const looks: [ThemeChoice, string][] = [
      ['system', 'Like the phone'],
      ['light', 'Light'],
      ['dark', 'Dark'],
    ];
    sheet.append(
      this.part('Look', '', [
        el(
          'div',
          { className: 'one', attrs: { role: 'group', 'aria-label': 'Light or dark' } },
          looks.map(([id, label]) => el('button', { text: label, attrs: { type: 'button', 'aria-pressed': String(this.theme === id) }, on: { click: () => this.setTheme(id) } })),
        ),
      ]),
      this.part('This phone', '', [
        el('div', { className: 'part-in' }, [
          s.email && el('p', { className: 'said', text: `Signed in as ${s.email}.` }),
          s.accountDeviceId &&
            el('div', {}, [
              el('p', { className: 'said', text: 'Its number, for whoever shares a team space with it:' }),
              el('span', { className: 'key', text: s.accountDeviceId }),
            ]),
          el('div', { className: 'acts' }, [
            btn('Lock', () => void this.controller.lock()),
            btn(
              'Remove from this phone',
              () => {
                if (typeof confirm === 'undefined' || confirm('Take your notes off this phone and sign out? They stay on your other devices.')) void this.controller.forget();
              },
              'danger',
            ),
          ]),
        ]),
      ]),
    );
    return sheet;
  }

  private renderSpaceItem(c: VaultChoice, active: boolean, onClick: () => void): HTMLElement {
    const says = c.kind === 'team' ? `Shared${c.team?.name && c.team.name !== c.name ? ` by ${c.team.name}` : ''}, ${roleWords(c.team?.role)}${c.team?.wrap ? '' : '. Its key hasn’t reached this phone yet'}` : 'Your own';
    return el('button', { className: 'row', attrs: { type: 'button', ...(active ? { 'aria-current': 'true' } : {}) }, on: { click: onClick } }, [
      el('span', { className: 'row-main' }, [el('b', { text: c.name }), el('span', { className: 'facts', text: says })]),
      active && el('span', { className: 'row-aside', attrs: { 'data-tone': 'here' }, text: 'open now' }),
    ]);
  }

  // ---- The foot -----------------------------------------------------------------------------------------------------

  private renderFoot(s: Snapshot): HTMLElement {
    const foot = el('footer', { className: 'foot' });
    if (s.problem) foot.append(el('div', { className: 'slip', attrs: { 'data-tone': 'bad', role: 'alert' } }, [el('span', { text: s.problem })]));
    if (s.notice) foot.append(el('div', { className: 'slip', attrs: { role: 'status' } }, [el('span', { text: s.notice }), btn('Close', () => this.controller.say(''), 'quiet')]));

    if (this.editingNotePath) {
      foot.append(this.renderTools(), this.doneRow(() => this.cancelEditing(), () => void this.saveEditing()));
      return foot;
    }
    if (this.starting) {
      const leave = () => {
        if ((this.starting?.title.trim() || this.starting?.body.trim()) && typeof confirm !== 'undefined' && !confirm('Leave without saving this note?')) return;
        this.starting = null;
        this.render();
      };
      foot.append(this.doneRow(leave, () => this.saveStart()));
      return foot;
    }

    const note = this.openNotePath ? s.notes.find((n) => n.path === this.openNotePath) : undefined;
    const channel = !note && this.tab === 'channels' ? s.channels.channels.find((c) => c.id === s.channels.activeChannelId) : undefined;
    if (channel) foot.append(...this.renderComposer(channel, s));
    else if (!note && this.tab === 'record') foot.append(this.renderRecordActs(s));
    else if (note || this.tab === 'today' || this.tab === 'tasks' || this.tab === 'notes') {
      const picks = el('div', { className: 'picks', attrs: { 'data-picks': '1' } });
      this.fillPicks(picks, s, note);
      foot.append(picks, this.renderLine(s, note));
    }
    foot.append(this.renderTabBar(s));
    return foot;
  }

  private doneRow(leave: () => void, save: () => void): HTMLElement {
    const keep = btn(this.editSaving ? 'Saving' : 'Save', save, 'main', { 'data-save-note': '1' });
    keep.disabled = this.editSaving;
    return el('div', { className: 'done-row' }, [btn('Cancel', leave), keep]);
  }

  private renderTools(): HTMLElement {
    return el(
      'div',
      { className: 'tools', attrs: { role: 'toolbar', 'aria-label': 'Format' } },
      FORMAT_TOOLS.map((tool) =>
        el(
          'button',
          {
            attrs: { type: 'button', title: tool.title, 'aria-label': tool.title, 'data-tool': tool.action },
            on: {
              // The words keep the keyboard: a press here must not take it away.
              pointerdown: (ev) => ev.preventDefault(),
              click: () => {
                const textarea = this.root.querySelector<HTMLTextAreaElement>('[data-note-editor]');
                if (!textarea) return;
                const res = applyFormatAction(textarea.value, textarea.selectionStart, textarea.selectionEnd, tool.action);
                textarea.value = res.value;
                this.editDraft = res.value;
                textarea.focus();
                textarea.setSelectionRange(res.selectionStart, res.selectionEnd);
              },
            },
          },
          [tool.label || el('i')],
        ),
      ),
    );
  }

  /** The line that writes and finds. */
  private renderLine(s: Snapshot, note?: NoteRec): HTMLElement {
    const finding = !note && this.tab === 'notes';
    const words = s.readOnly ? 'Find a note' : note ? 'Add to this note' : finding ? 'Find or start a note' : this.tab === 'tasks' ? 'Add a task, or find' : 'Write or find';
    const input = el('input', {
      attrs: {
        type: finding ? 'search' : 'text',
        placeholder: words,
        'aria-label': words,
        'data-focus-id': finding ? 'find' : 'line',
        autocomplete: 'off',
        enterkeyhint: finding || s.readOnly ? 'search' : 'done',
      },
      on: {
        input: () => {
          if (finding) this.searchQuery = input.value;
          else this.line = input.value;
          const picks = this.root.querySelector<HTMLElement>('[data-picks]');
          if (picks) this.fillPicks(picks, this.controller.s, note);
          if (finding) this.renderNoteListOnly(this.controller.s);
        },
      },
    });
    input.value = finding ? this.searchQuery : this.line;
    return el(
      'form',
      {
        className: 'line',
        on: {
          submit: (ev) => {
            ev.preventDefault();
            const now = this.controller.s;
            const hit = finding && this.searchQuery.trim() ? search(now.notes, this.searchQuery)[0] : undefined;
            if (hit) this.openNote(hit.path);
            else this.picksFor(now, note)[0]?.go();
          },
        },
      },
      [
        note && btn('Back', () => this.goBack(), 'quiet'),
        el('div', { className: 'line-in' }, [input]),
        note && !s.readOnly && btn('Edit', () => this.startEditing(note), 'quiet', { 'data-edit-note': '1' }),
      ],
    );
  }

  private goBack() {
    this.openNotePath = null;
    this.line = '';
    this.render();
  }

  private fillPicks(host: HTMLElement, s: Snapshot, note?: NoteRec) {
    host.textContent = '';
    const typed = (!note && this.tab === 'notes' ? this.searchQuery : this.line).trim();
    const picks = this.picksFor(s, note);
    // On Notes, Enter opens the first note that matches, and only starts one when none does.
    host.toggleAttribute('data-second', !note && this.tab === 'notes' && search(s.notes, typed).length > 0);
    for (const p of picks) host.append(el('button', { className: 'pick', attrs: { type: 'button' }, on: { click: p.go } }, [el('b', { text: p.say }), p.sub && el('small', { text: p.sub })]));
    if (!typed) return;
    if (!picks.length && s.readOnly && this.tab !== 'notes') host.append(el('div', { className: 'pick' }, [el('small', { text: 'No note has those words in it.' })]));
    if (!s.readOnly && !note && this.tab === 'tasks' && !parseDue(typed)) {
      const day = el('input', { attrs: { type: 'date', 'aria-label': 'The day it’s for', min: s.today }, on: { input: () => void (this.lineDay = day.value) } });
      day.value = this.lineDay || addDays(s.today, 7);
      host.append(el('div', { className: 'pick pick-day' }, [day, btn('Add for that day', () => this.addTask(typed, day.value))]));
    }
  }

  /** What the line would do with what is typed, the likeliest first. */
  private picksFor(s: Snapshot, note?: NoteRec): Pick[] {
    const finding = !note && this.tab === 'notes';
    const typed = (finding ? this.searchQuery : this.line).trim();
    if (!typed) return [];
    const same = (n: NoteRec) => named(n.title).toLowerCase() === typed.toLowerCase();
    const start: Pick = { say: `Start a note called “${typed}”`, go: () => this.start(typed) };
    if (finding) return s.readOnly || typed.startsWith('#') || s.notes.some(same) ? [] : [start];

    const hits = typed.length > 1 ? search(s.notes, typed) : [];
    const finds = hits.slice(0, s.readOnly ? 5 : 2).map((n): Pick => ({ say: named(n.title), sub: ['Open this note', folderOf(n.path)].filter(Boolean).join(', in '), go: () => this.openNote(n.path) }));
    if (s.readOnly) return finds;

    const path = note?.path ?? s.dailyNote?.path ?? `Daily/${s.today}.md`;
    const line = note ? `- ${typed}` : `- ${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')} ${typed}`;
    const add: Pick = {
      say: note ? 'Add to this note' : 'Add to today’s note',
      go: () => {
        this.line = '';
        void this.controller.append(path, [line]).then(() => this.told(note ? 'Added.' : 'Added to today’s note.')).catch(this.wentWrong);
      },
    };
    const due = parseDue(typed);
    const task: Pick = due
      ? { say: `New task: ${due.rest || typed}`, sub: dueDay(due.iso, s.today).words, go: () => this.addTask(due.rest || typed, due.iso) }
      : { say: 'New task', sub: 'No day on it', go: () => this.addTask(typed) };
    if (note) return [add, task, ...finds];
    if (this.tab === 'tasks') {
      const more: Pick[] = due ? [] : [{ say: 'New task for today', go: () => this.addTask(typed, s.today) }, { say: 'New task for tomorrow', go: () => this.addTask(typed, addDays(s.today, 1)) }];
      return [task, ...more, ...finds.slice(0, 1)];
    }
    // A few letters that begin a note's name are most likely looking for it.
    const meant = typed.length > 2 && finds[0] && named(hits[0]!.title).toLowerCase().startsWith(typed.toLowerCase());
    return meant ? [...finds, add, task] : [add, task, ...finds, ...(typed.length <= 60 && !finds.length ? [start] : [])];
  }

  private addTask(words: string, day?: string) {
    this.line = '';
    this.lineDay = '';
    void this.controller
      .addTask(words, day)
      .then(() => this.told(day ? `Task added for ${dueDay(day, this.controller.s.today).words.replace(/^To/, 'to')}.` : 'Task added.'))
      .catch(this.wentWrong);
  }

  private renderComposer(channel: TeamChannel, s: Snapshot): HTMLElement[] {
    const back = btn(
      'Back',
      () => {
        this.channelReplyTo = null;
        this.reactingTo = null;
        void this.controller.openChannel(null);
      },
      'quiet',
    );
    // Respect strict read-only viewer role: hide composer completely for viewers.
    if (s.readOnly) return [el('div', { className: 'line' }, [back, el('p', { className: 'facts', text: 'You can read this channel, not write in it.' })])];

    const out: HTMLElement[] = [];
    if (this.channelReplyTo) {
      out.push(
        el('div', { className: 'reply-to' }, [
          el('p', { className: 'facts', text: `Answering ${this.channelReplyTo.senderName}: ${this.channelReplyTo.preview}` }),
          btn(
            'Close',
            () => {
              this.channelReplyTo = null;
              this.render();
            },
            'quiet',
          ),
        ]),
      );
    }
    const words = s.online ? `Write to ${channelName(channel)}` : 'You’re offline';
    const input = el('input', {
      attrs: { type: 'text', 'data-focus-id': 'channel-draft', placeholder: words, 'aria-label': words, autocomplete: 'off', enterkeyhint: 'send' },
      on: { input: () => void (this.channelDraft = input.value) },
    });
    input.value = this.channelDraft;
    input.disabled = !s.online || this.channelSending;
    const send = btn(this.channelSending ? 'Sending' : 'Send', () => {}, 'main', { type: 'submit' });
    send.disabled = !s.online || this.channelSending;
    out.push(
      el(
        'form',
        {
          className: 'line',
          on: {
            submit: (ev) => {
              ev.preventDefault();
              const body = this.channelDraft.trim();
              if (!body || this.channelSending) return;
              const parentId = this.channelReplyTo?.id ?? null;
              this.channelSending = true;
              this.render();
              void this.controller
                .sendChannelMessage(channel.id, body, parentId)
                .then(() => {
                  this.channelDraft = '';
                  this.channelReplyTo = null;
                })
                .catch(this.wentWrong)
                .finally(() => {
                  this.channelSending = false;
                  this.render();
                });
            },
          },
        },
        [back, el('div', { className: 'line-in' }, [input]), send],
      ),
    );
    return out;
  }

  private renderRecordActs(s: Snapshot): HTMLElement {
    const go = (text: string, act: () => void, kind = '') => {
      const b = btn(text, act, kind);
      b.disabled = s.readOnly || this.recSaving;
      return b;
    };
    if (this.recState === 'idle') return el('div', { className: 'rec-acts' }, [go(this.recSaving ? 'Putting it away' : 'Start recording', () => void this.startRecording(), 'main')]);
    return el('div', { className: 'rec-acts' }, [
      go(this.recState === 'paused' ? 'Go on' : 'Pause', () => {
        if (this.recState === 'paused') this.recorder.resume();
        else this.recorder.pause();
        this.render();
      }),
      go(this.recSaving ? 'Putting it away' : 'Stop and keep', () => void this.stopAndQueueRecording(), 'main'),
    ]);
  }

  private renderTabBar(s: Snapshot): HTMLElement {
    const tabs = (Object.keys(PLACES) as TabId[]).filter((id) => id !== 'channels' || s.activeVault?.kind === 'team');
    return el(
      'nav',
      { className: 'places', attrs: { 'aria-label': 'Places', ...(tabs.length > 5 ? { 'data-many': '1' } : {}) } },
      tabs.map((id) =>
        el('button', { attrs: { type: 'button', ...(this.tab === id ? { 'aria-current': 'page' } : {}) }, on: { click: () => this.goTo(id) } }, [
          PLACES[id],
          id === 'channels' && s.channelsUnread > 0 && el('small', { text: s.channelsUnread > 99 ? '99+' : String(s.channelsUnread), attrs: { 'aria-label': `${s.channelsUnread} new` } }),
          id === 'record' && this.recState !== 'idle' && el('small', { className: 'late', text: 'on' }),
        ]),
      ),
    );
  }
}

/** "#roastery", or the other person's name. */
function channelName(c: TeamChannel): string {
  return c.kind === 'dm' ? c.name : `#${c.name}`;
}
