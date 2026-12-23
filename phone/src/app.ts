// SPDX-License-Identifier: AGPL-3.0-or-later
// Ironleaf Phone PWA shell: Enterprise 2030 mobile companion with full Markdown note editor
// (YAML frontmatter preserved + formatting bar + 1-tap Read Mode checkboxes), XSS-safe DOM Markdown renderer,
// encrypted Team Channels (hidden in Personal Vault, viewer read-only enforced), paid-only Web Push opt-in,
// offline meeting recorder, and canonical Ironleaf VaultMark branding.

import type { DecryptedChannelMessage, TeamChannel } from './channels';
import { Controller, type Snapshot, type VaultChoice } from './controller';
import {
  applyFormatAction,
  joinFrontmatter,
  resolveWikilinkTarget,
  splitFrontmatter,
  type FormatAction,
} from './editor';
import { renderMarkdown } from './markdown';
import { search, type NoteRec } from './model';
import { formatElapsed, PhoneAudioRecorder, type RecorderState } from './recorder';
import type { VaultTask } from '../../src/shared/tasks';

export type TabId = 'today' | 'tasks' | 'notes' | 'channels' | 'record' | 'vault';
type TaskFilter = 'open' | 'due' | 'done' | 'all';
type ThemeChoice = 'system' | 'dark' | 'light';

const THEME_KEY = 'il.phone.theme';
const QUICK_REACTIONS = ['👍', '✅', '❤️', '🔥', '👀'] as const;

const SQUIRCLE_TILE_PATH =
  'M1011.71 512.00L1011.65 625.42L1011.47 661.64L1011.17 687.95L1010.75 709.35L1010.21 727.70L1009.54 743.91L1008.76 758.54L1007.85 771.90L1006.82 784.26L1005.67 795.76L1004.39 806.54L1002.99 816.68L1001.47 826.28L999.82 835.38L998.04 844.04L996.13 852.30L994.10 860.18L991.94 867.73L989.64 874.96L987.22 881.89L984.66 888.55L981.96 894.95L979.12 901.10L976.15 907.02L973.03 912.71L969.77 918.19L966.37 923.47L962.81 928.55L959.10 933.44L955.24 938.14L951.21 942.67L947.02 947.02L942.67 951.21L938.14 955.24L933.44 959.10L928.55 962.81L923.47 966.37L918.19 969.77L912.71 973.03L907.02 976.15L901.10 979.12L894.95 981.96L888.55 984.66L881.89 987.22L874.96 989.64L867.73 991.94L860.18 994.10L852.30 996.13L844.04 998.04L835.38 999.82L826.28 1001.47L816.68 1002.99L806.54 1004.39L795.76 1005.67L784.26 1006.82L771.90 1007.85L758.54 1008.76L743.91 1009.54L727.70 1010.21L709.35 1010.75L687.95 1011.17L661.64 1011.47L625.42 1011.65L512.00 1011.71L398.58 1011.65L362.36 1011.47L336.05 1011.17L314.65 1010.75L296.30 1010.21L280.09 1009.54L265.46 1008.76L252.10 1007.85L239.74 1006.82L228.24 1005.67L217.46 1004.39L207.32 1002.99L197.72 1001.47L188.62 999.82L179.96 998.04L171.70 996.13L163.82 994.10L156.27 991.94L149.04 989.64L142.11 987.22L135.45 984.66L129.05 981.96L122.90 979.12L116.98 976.15L111.29 973.03L105.81 969.77L100.53 966.37L95.45 962.81L90.56 959.10L85.86 955.24L81.33 951.21L76.98 947.02L72.79 942.67L68.76 938.14L64.90 933.44L61.19 928.55L57.63 923.47L54.23 918.19L50.97 912.71L47.85 907.02L44.88 901.10L42.04 894.95L39.34 888.55L36.78 881.89L34.36 874.96L32.06 867.73L29.90 860.18L27.87 852.30L25.96 844.04L24.18 835.38L22.53 826.28L21.01 816.68L19.61 806.54L18.33 795.76L17.18 784.26L16.15 771.90L15.24 758.54L14.46 743.91L13.79 727.70L13.25 709.35L12.83 687.95L12.53 661.64L12.35 625.42L12.29 512.00L12.35 398.58L12.53 362.36L12.83 336.05L13.25 314.65L13.79 296.30L14.46 280.09L15.24 265.46L16.15 252.10L17.18 239.74L18.33 228.24L19.61 217.46L21.01 207.32L22.53 197.72L24.18 188.62L25.96 179.96L27.87 171.70L29.90 163.82L32.06 156.27L34.36 149.04L36.78 142.11L39.34 135.45L42.04 129.05L44.88 122.90L47.85 116.98L50.97 111.29L54.23 105.81L57.63 100.53L61.19 95.45L64.90 90.56L68.76 85.86L72.79 81.33L76.98 76.98L81.33 72.79L85.86 68.76L90.56 64.90L95.45 61.19L100.53 57.63L105.81 54.23L111.29 50.97L116.98 47.85L122.90 44.88L129.05 42.04L135.45 39.34L142.11 36.78L149.04 34.36L156.27 32.06L163.82 29.90L171.70 27.87L179.96 25.96L188.62 24.18L197.72 22.53L207.32 21.01L217.46 19.61L228.24 18.33L239.74 17.18L252.10 16.15L265.46 15.24L280.09 14.46L296.30 13.79L314.65 13.25L336.05 12.83L362.36 12.53L398.58 12.35L512.00 12.29L625.42 12.35L661.64 12.53L687.95 12.83L709.35 13.25L727.70 13.79L743.91 14.46L758.54 15.24L771.90 16.15L784.26 17.18L795.76 18.33L806.54 19.61L816.68 21.01L826.28 22.53L835.38 24.18L844.04 25.96L852.30 27.87L860.18 29.90L867.73 32.06L874.96 34.36L881.89 36.78L888.55 39.34L894.95 42.04L901.10 44.88L907.02 47.85L912.71 50.97L918.19 54.23L923.47 57.63L928.55 61.19L933.44 64.90L938.14 68.76L942.67 72.79L947.02 76.98L951.21 81.33L955.24 85.86L959.10 90.56L962.81 95.45L966.37 100.53L969.77 105.81L973.03 111.29L976.15 116.98L979.12 122.90L981.96 129.05L984.66 135.45L987.22 142.11L989.64 149.04L991.94 156.27L994.10 163.82L996.13 171.70L998.04 179.96L999.82 188.62L1001.47 197.72L1002.99 207.32L1004.39 217.46L1005.67 228.24L1006.82 239.74L1007.85 252.10L1008.76 265.46L1009.54 280.09L1010.21 296.30L1010.75 314.65L1011.17 336.05L1011.47 362.36L1011.65 398.58Z';

let markIdSeq = 0;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: { className?: string; text?: string; attrs?: Record<string, string>; on?: Record<string, EventListener> } = {},
  children: (Node | string | null | undefined | false)[] = [],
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

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

function svgIcon(paths: string[], className = 'tab-icon', viewBox = '0 0 24 24'): SVGSVGElement {
  const svg = svgEl('svg', {
    viewBox,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.85',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
    ...(className ? { class: className } : {}),
  });
  for (const d of paths) svg.appendChild(svgEl('path', { d }));
  return svg;
}

/** Exact canonical Ironleaf iron-squircle folded-corner VaultMark (matches ironleaf-brand/mark-tile.svg). */
export function brandMark(size = 26): SVGSVGElement {
  const id = ++markIdSeq;
  const gId = `il-tile-g-${id}`;
  const eId = `il-tile-e-${id}`;
  const svg = svgEl('svg', {
    viewBox: '0 0 1024 1024',
    width: String(size),
    height: String(size),
    'aria-hidden': 'true',
    class: 'brand-mark',
  });
  const defs = svgEl('defs');
  const grad = svgEl('linearGradient', { id: gId, x1: '0', y1: '0', x2: '0', y2: '1' });
  grad.append(
    svgEl('stop', { offset: '0', 'stop-color': '#2E343C' }),
    svgEl('stop', { offset: '1', 'stop-color': '#1C2026' }),
  );
  const rim = svgEl('linearGradient', { id: eId, x1: '0', y1: '0', x2: '0', y2: '1' });
  rim.append(
    svgEl('stop', { offset: '0', 'stop-color': '#FFFFFF', 'stop-opacity': '.16' }),
    svgEl('stop', { offset: '.5', 'stop-color': '#FFFFFF', 'stop-opacity': '0' }),
  );
  defs.append(grad, rim);
  svg.append(
    defs,
    svgEl('path', { d: SQUIRCLE_TILE_PATH, fill: `url(#${gId})` }),
    svgEl('path', { d: SQUIRCLE_TILE_PATH, fill: 'none', stroke: `url(#${eId})`, 'stroke-width': '6.14' }),
    svgEl('path', { fill: '#F5F2EA', d: 'M319.57 679.87L228.81 770.63L253.37 795.19L344.13 704.43Z' }),
    svgEl('path', {
      fill: '#F5F2EA',
      d: 'M299.82 724.18C318.24 513.57 216.06 307.13 438.63 265.03L620.66 230.59L585.59 415.99L374.03 627.55L396.45 649.97L608.01 438.41L793.41 403.34L758.97 585.37C716.87 807.94 510.43 705.76 299.82 724.18Z',
    }),
    svgEl('path', { fill: '#7CC197', d: 'M654.13 224.26L799.74 369.87L620.16 403.84Z' }),
  );
  return svg;
}

const ICONS: Record<string, string[]> = {
  today: ['M8 2v4', 'M16 2v4', 'M3 10h18', 'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z'],
  tasks: ['M9 11l3 3L22 4', 'M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11'],
  notes: ['M4 19.5A2.5 2.5 0 0 1 6.5 17H20', 'M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z'],
  channels: ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'],
  record: ['M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z', 'M19 10v2a7 7 0 0 1-14 0v-2', 'M12 19v3', 'M8 22h8'],
  vault: ['M21 12a9 9 0 0 1-9 9m9-9a9 9 0 0 0-9-9m9 9H3m9 9a9 9 0 0 1-9-9m9 9c1.66 0 3-4.03 3-9s-1.34-9-3-9m0 18c-1.66 0-3-4.03-3-9s1.34-9 3-9'],
  check: ['M5 13l4 4L19 7'],
  back: ['M19 12H5', 'M12 19l-7-7 7-7'],
  edit: ['M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7', 'M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z'],
  stop: ['M6 6h12v12H6z'],
  send: ['M22 2L11 13', 'M22 2l-7 20-4-9-9-4 20-7z'],
};

const FORMAT_TOOLS: { action: FormatAction; label: string; title: string }[] = [
  { action: 'heading', label: 'H', title: 'Heading' },
  { action: 'bold', label: 'B', title: 'Bold' },
  { action: 'italic', label: 'I', title: 'Italic' },
  { action: 'checklist', label: 'Check', title: 'Checklist' },
  { action: 'bullet', label: 'List', title: 'Bullet list' },
  { action: 'wikilink', label: '[[Link]]', title: 'Wikilink' },
  { action: 'quote', label: 'Quote', title: 'Blockquote' },
  { action: 'code', label: '</>', title: 'Code' },
];

function stripFrontmatter(md: string): string {
  return splitFrontmatter(md).body;
}

function roleLabel(role?: string): string {
  switch (role) {
    case 'owner':
      return 'Owner';
    case 'admin':
      return 'Admin';
    case 'viewer':
      return 'View-only';
    case 'member':
      return 'Member';
    default:
      return '';
  }
}

function formatDayHeading(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}

function formatSyncTime(ms: number): string {
  if (!ms) return 'Not synced yet';
  return new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

function formatMessageTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export class PhoneApp {
  private tab: TabId = 'today';
  private taskFilter: TaskFilter = 'open';
  private searchQuery = '';
  private openNotePath: string | null = null;
  private editingNotePath: string | null = null;
  private editFrontmatter = '';
  private editFieldCount = 0;
  private editDraft = '';
  private editOriginal = '';
  private editSaving = false;
  private captureOpen = false;
  private recTitle = '';
  private recElapsedMs = 0;
  private recState: RecorderState = 'idle';
  private recError = '';
  private recSaving = false;
  private channelDraft = '';
  private channelReplyTo: { id: number; senderName: string; preview: string } | null = null;
  private channelSending = false;
  private theme: ThemeChoice = 'system';
  private objectUrls: string[] = [];
  private readonly recorder: PhoneAudioRecorder;

  constructor(
    private readonly root: HTMLElement,
    readonly controller: Controller,
  ) {
    this.loadTheme();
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
  }

  private updateRecorderLiveDom() {
    const timer = this.root.querySelector<HTMLElement>('[data-rec-timer]');
    if (timer) timer.textContent = formatElapsed(this.recElapsedMs);
  }

  private updateTopbarStatusOnly(s: Snapshot) {
    const pill = this.root.querySelector<HTMLElement>('[data-sync-pill]');
    if (!pill) return;
    const { label, cls } = this.statusPillInfo(s);
    pill.textContent = label;
    pill.className = cls;
  }

  async mount(): Promise<void> {
    this.render();
    await this.controller.start();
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
    const ta = this.root.querySelector<HTMLTextAreaElement>('[data-note-editor]');
    ta?.focus();
  }

  private cancelEditing() {
    if (this.editDraft !== this.editOriginal) {
      if (typeof confirm !== 'undefined' && !confirm('Discard your unsaved changes to this note?')) return;
    }
    this.editingNotePath = null;
    this.editDraft = '';
    this.editOriginal = '';
    this.editFrontmatter = '';
    this.editFieldCount = 0;
    this.render();
  }

  private async saveEditing() {
    const path = this.editingNotePath;
    if (!path || this.editSaving) return;
    this.editSaving = true;
    const fullText = joinFrontmatter(this.editFrontmatter, this.editDraft);
    try {
      await this.controller.saveNote(path, fullText);
      this.editingNotePath = null;
      this.editDraft = '';
      this.editOriginal = '';
      this.editFrontmatter = '';
      this.editFieldCount = 0;
      this.controller.say(this.controller.s.online ? 'Note saved.' : 'Note saved offline. It will sync when back online.');
    } catch (err) {
      this.controller.say((err as Error).message);
    } finally {
      this.editSaving = false;
      this.render();
    }
  }

  private openWikilink(target: string) {
    const match = resolveWikilinkTarget(target, this.controller.s.notes);
    if (!match) {
      this.controller.say(`Note "${target}" is not in this vault.`);
      return;
    }
    this.editingNotePath = null;
    this.openNotePath = match;
    this.tab = 'notes';
    this.render();
  }

  private filterByTag(tag: string) {
    this.openNotePath = null;
    this.editingNotePath = null;
    this.tab = 'notes';
    this.searchQuery = `#${tag}`;
    this.render();
  }

  render(): void {
    const activeEl = typeof document !== 'undefined' ? (document.activeElement as HTMLInputElement | HTMLTextAreaElement | null) : null;
    const focusId = activeEl?.getAttribute?.('data-focus-id') ?? null;
    const selStart = focusId && typeof activeEl?.selectionStart === 'number' ? activeEl.selectionStart : null;
    const selEnd = focusId && typeof activeEl?.selectionEnd === 'number' ? activeEl.selectionEnd : null;

    this.revokeObjectUrls();
    const s = this.controller.s;
    this.root.textContent = '';

    if (s.phase !== 'open') {
      this.editingNotePath = null;
      this.root.append(this.renderAuthPhase(s));
      return;
    }

    // Hide Channels tab automatically if user switched into a Personal Vault.
    if (this.tab === 'channels' && s.activeVault?.kind !== 'team') {
      this.tab = 'today';
    }
    if (s.readOnly && this.editingNotePath) {
      this.editingNotePath = null;
    }

    const shell = el('div', { className: 'shell' }, [
      this.renderTopbar(s),
      this.renderMain(s),
      this.renderTabBar(s),
    ]);
    this.root.append(shell);

    if (focusId) {
      const nextEl = this.root.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[data-focus-id="${focusId}"]`);
      if (nextEl && !nextEl.disabled) {
        nextEl.focus();
        if (selStart !== null && selEnd !== null) {
          try {
            nextEl.setSelectionRange(selStart, selEnd);
          } catch {}
        }
      }
    }
  }

  private renderAuthPhase(s: Snapshot): HTMLElement {
    const screen = el('div', { className: 'auth-screen' });
    const hero = el('div', { className: 'auth-hero' }, [
      brandMark(48),
      el('h1', { text: 'Ironleaf' }),
    ]);
    screen.append(hero);

    if (s.problem && s.phase !== 'upgrade') {
      screen.append(el('div', { className: 'banner banner-error', text: s.problem }));
    }

    if (s.phase === 'loading') {
      screen.append(el('p', { className: 'muted', text: 'Opening your encrypted vault...' }));
      return screen;
    }

    if (s.phase === 'no-config') {
      screen.append(
        el('div', { className: 'card' }, [
          el('h2', { className: 'card-title', text: 'Sign-in configuration needed' }),
          el('p', {
            className: 'muted small',
            text: 'Set data-issuer and data-client on the ironleaf-signin meta tag when hosting the Ironleaf Phone web app.',
          }),
        ]),
      );
      return screen;
    }

    if (s.phase === 'upgrade') {
      screen.append(
        el('div', { className: 'card' }, [
          el('h2', { className: 'card-title', text: 'Paid plan required for Ironleaf Phone' }),
          el('p', {
            className: 'small',
            text:
              s.problem ||
              'Encrypted away-from-home mobile sync and Team Channels require a paid Ironleaf plan (Standard, Plus, Pro, or Teams).',
          }),
          el('p', {
            className: 'muted small',
            text: 'Using the free Community plan? You can capture notes and photos over local home Wi-Fi directly from Ironleaf on your PC.',
          }),
          el('div', { className: 'row-wrap' }, [
            el('button', {
              className: 'btn btn-primary grow',
              text: 'Check plan again',
              attrs: { type: 'button' },
              on: { click: () => this.controller.retryChoices() },
            }),
            el('button', {
              className: 'btn btn-secondary grow',
              text: 'Sign out',
              attrs: { type: 'button' },
              on: { click: () => void this.controller.forget() },
            }),
          ]),
        ]),
      );
      return screen;
    }

    if (s.phase === 'signin') {
      screen.append(
        el('p', {
          className: 'muted',
          text: 'End-to-end encrypted Markdown notes, tasks, Team Channels, and offline meeting recording.',
        }),
        el('button', {
          className: 'btn btn-primary btn-full',
          text: 'Sign in with Kaitiaki ID',
          on: { click: () => void this.controller.signIn() },
        }),
      );
      return screen;
    }

    if (s.phase === 'pick') {
      const card = el('div', { className: 'card' }, [
        el('div', { className: 'card-header' }, [
          el('h2', { className: 'card-title', text: 'Choose a vault or Team Space' }),
          el('button', {
            className: 'btn btn-secondary btn-sm',
            text: 'Refresh',
            on: { click: () => this.controller.retryChoices() },
          }),
        ]),
      ]);
      if (!s.choices.length) {
        card.append(
          el('p', {
            className: 'muted small',
            text: 'No synced vaults or Team Spaces were found for this account yet. Turn on Ironleaf Sync on your PC first.',
          }),
        );
      } else {
        const list = el('div', { className: 'list' });
        for (const c of s.choices) list.append(this.renderSpaceItem(c, false, () => this.controller.choose(c)));
        card.append(list);
      }
      screen.append(card);
      return screen;
    }

    // phase === 'join' | 'locked'
    const isLocked = s.phase === 'locked';
    const form = el('form', {
      className: 'card',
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
    form.append(
      el('h2', { className: 'card-title', text: isLocked ? 'Unlock this phone' : `Open ${s.choice?.name ?? 'your vault'}` }),
      el('p', {
        className: 'muted small',
        text: 'Enter your sync passphrase or 52-character recovery key. Your key stays wrapped on this device.',
      }),
      el('input', {
        className: 'field',
        attrs: {
          name: 'secret',
          type: 'password',
          autocomplete: 'current-password',
          placeholder: 'Sync passphrase or recovery key',
          required: 'true',
        },
      }),
    );

    if (s.unlocking !== null) {
      const pct = Math.round(Math.max(0, Math.min(1, s.unlocking)) * 100);
      const fill = el('div', { className: 'progress-fill' });
      fill.style.width = `${pct}%`;
      form.append(el('div', { className: 'progress-track' }, [fill]));
    }

    const unlockBtn = el('button', {
      className: 'btn btn-primary btn-full',
      text: s.unlocking !== null ? 'Unlocking...' : isLocked ? 'Unlock' : 'Open vault',
      attrs: { type: 'submit' },
    });
    unlockBtn.disabled = s.unlocking !== null;
    form.append(unlockBtn);

    if (s.choices.length > 1) {
      form.append(
        el('button', {
          className: 'btn btn-secondary btn-full',
          text: 'Back to vaults and Team Spaces',
          attrs: { type: 'button' },
          on: { click: () => void this.controller.loadChoices() },
        }),
      );
    }
    screen.append(form);
    return screen;
  }

  private statusPillInfo(s: Snapshot): { label: string; cls: string } {
    const label =
      s.status === 'syncing'
        ? 'Syncing...'
        : s.status === 'offline' || !s.online
          ? s.waiting ? `Offline (${s.waiting})` : 'Offline'
          : s.status === 'signed-out'
            ? 'Sign in again'
            : s.status === 'problem'
              ? 'Sync issue'
              : s.waiting
                ? `${s.waiting} queued`
                : 'Synced';

    const cls =
      s.status === 'problem' || s.status === 'signed-out'
        ? 'pill pill-danger'
        : s.status === 'offline' || !s.online || s.waiting
          ? 'pill pill-warn'
          : 'pill pill-ok';
    return { label, cls };
  }

  private renderTopbar(s: Snapshot): HTMLElement {
    const { label, cls } = this.statusPillInfo(s);
    const titleMap: Record<TabId, string> = {
      today: 'Today',
      tasks: 'Tasks',
      notes: 'Notes',
      channels: 'Channels',
      record: 'Record',
      vault: 'Settings',
    };

    return el('header', { className: 'topbar' }, [
      el('div', { className: 'topbar-title' }, [
        brandMark(26),
        el('h1', { text: titleMap[this.tab] }),
        s.activeVault && el('span', { className: 'space-chip', text: s.activeVault.name }),
      ]),
      el('button', {
        className: cls,
        text: label,
        attrs: { type: 'button', 'aria-label': 'Sync status', 'data-sync-pill': '1' },
        on: { click: () => void this.controller.syncNow() },
      }),
    ]);
  }

  private renderMain(s: Snapshot): HTMLElement {
    const main = el('main', { className: 'main' });

    if (s.readOnly) {
      main.append(
        el('div', {
          className: 'banner banner-warn',
          text: 'View-only Team Space. You can read notes, channels, and search offline; editing and posting are disabled.',
        }),
      );
    }
    if (s.problem) {
      main.append(el('div', { className: 'banner banner-error', text: s.problem }));
    }
    if (s.notice) {
      main.append(
        el('div', { className: 'banner banner-info' }, [
          el('span', { text: s.notice }),
          el('button', {
            className: 'btn btn-sm',
            text: 'Dismiss',
            attrs: { type: 'button' },
            on: { click: () => this.controller.say('') },
          }),
        ]),
      );
    }

    if (this.editingNotePath) {
      const note = s.notes.find((n) => n.path === this.editingNotePath);
      if (note) {
        main.append(this.renderNoteEditor(note));
        return main;
      }
      this.editingNotePath = null;
    }

    if (this.openNotePath) {
      const note = s.notes.find((n) => n.path === this.openNotePath);
      if (note) {
        main.append(this.renderNoteReader(note, s));
        return main;
      }
      this.openNotePath = null;
    }

    switch (this.tab) {
      case 'today':
        main.append(...this.renderTodayTab(s));
        break;
      case 'tasks':
        main.append(...this.renderTasksTab(s));
        break;
      case 'notes':
        main.append(...this.renderNotesTab(s));
        break;
      case 'channels':
        main.append(...this.renderChannelsTab(s));
        break;
      case 'record':
        main.append(...this.renderRecordTab(s));
        break;
      case 'vault':
        main.append(...this.renderVaultTab(s));
        break;
    }
    return main;
  }

  private renderTodayTab(s: Snapshot): HTMLElement[] {
    const out: HTMLElement[] = [];

    const dailyCard = el('section', { className: 'card' }, [
      el('div', { className: 'card-header' }, [
        el('div', {}, [
          el('h2', { className: 'card-title', text: formatDayHeading(s.today) }),
          el('div', { className: 'small muted', text: s.dailyNote ? s.dailyNote.path : `Daily/${s.today}.md` }),
        ]),
        s.dailyNote &&
          el('button', {
            className: 'btn btn-secondary btn-sm',
            text: 'Open',
            attrs: { type: 'button' },
            on: {
              click: () => {
                this.openNotePath = s.dailyNote!.path;
                this.render();
              },
            },
          }),
      ]),
    ]);

    if (s.dailyNote) {
      const preview = stripFrontmatter(s.dailyNote.text).trim().slice(0, 320);
      dailyCard.append(el('p', { className: 'small muted', text: preview || 'Empty daily note.' }));
    } else {
      dailyCard.append(el('p', { className: 'small muted', text: 'No daily note for today yet.' }));
    }

    if (!s.readOnly) {
      const dailyPath = s.dailyNote?.path ?? `Daily/${s.today}.md`;
      const input = el('input', {
        className: 'field grow',
        attrs: { type: 'text', placeholder: 'Add a line to today’s note...' },
      });
      const form = el(
        'form',
        {
          className: 'row',
          on: {
            submit: (ev) => {
              ev.preventDefault();
              const val = input.value.trim();
              if (!val) return;
              input.value = '';
              const now = new Date();
              const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
              void this.controller.append(dailyPath, [`- ${hhmm} ${val}`]).catch((err) => this.controller.say((err as Error).message));
            },
          },
        },
        [input, el('button', { className: 'btn btn-primary btn-sm', text: 'Add', attrs: { type: 'submit' } })],
      );
      dailyCard.append(form);
    }
    out.push(dailyCard);

    const dueCard = el('section', { className: 'card' }, [
      el('div', { className: 'card-header' }, [
        el('h2', { className: 'card-title', text: `Due today & overdue (${s.due.length})` }),
        el('button', {
          className: 'btn btn-secondary btn-sm',
          text: 'All tasks',
          attrs: { type: 'button' },
          on: {
            click: () => {
              this.tab = 'tasks';
              this.render();
            },
          },
        }),
      ]),
    ]);
    if (!s.due.length) {
      dueCard.append(el('div', { className: 'empty-state', text: 'Nothing overdue or due today.' }));
    } else {
      const list = el('div', { className: 'list' });
      for (const t of s.due.slice(0, 12)) list.append(this.renderTaskRow(t, s));
      dueCard.append(list);
    }
    out.push(dueCard);

    if (s.meetings.length) {
      const meetCard = el('section', { className: 'card' }, [
        el('h2', { className: 'card-title', text: `Today’s meetings (${s.meetings.length})` }),
      ]);
      const list = el('div', { className: 'list' });
      for (const m of s.meetings) {
        list.append(
          el(
            'button',
            {
              className: 'note-row',
              attrs: { type: 'button' },
              on: {
                click: () => {
                  this.openNotePath = m.path;
                  this.render();
                },
              },
            },
            [
              el('span', { className: 'note-row-title', text: m.time ? `${m.time} ${m.title}` : m.title }),
              m.recordedOnPhone && el('span', { className: 'small muted', text: 'Recorded on phone' }),
            ],
          ),
        );
      }
      meetCard.append(list);
      out.push(meetCard);
    }

    return out;
  }

  private renderTaskRow(t: VaultTask, s: Snapshot): HTMLElement {
    const btn = el(
      'button',
      {
        className: t.done ? 'task-check done' : 'task-check',
        attrs: {
          type: 'button',
          role: 'checkbox',
          'aria-checked': String(t.done),
          'aria-label': t.done ? `Mark ${t.words} incomplete` : `Mark ${t.words} complete`,
        },
        on: {
          click: () => {
            if (s.readOnly) return;
            void this.controller.tick(t, !t.done).catch((err) => this.controller.say((err as Error).message));
          },
        },
      },
      [t.done ? svgIcon(ICONS.check, 'md-check-icon') : null],
    );
    btn.disabled = s.readOnly;

    const dueClass = t.due && !t.done ? (t.due < s.today ? 'due-overdue' : t.due === s.today ? 'due-today' : '') : '';
    return el('div', { className: 'task-row' }, [
      btn,
      el('div', { className: 'task-body' }, [
        el('div', { className: t.done ? 'task-title done' : 'task-title', text: t.words }),
        el('div', { className: 'task-meta' }, [
          t.due && el('span', { className: dueClass, text: t.due < s.today && !t.done ? `Overdue ${t.due}` : `Due ${t.due}` }),
          el('span', { text: t.title }),
        ]),
      ]),
    ]);
  }

  private renderTasksTab(s: Snapshot): HTMLElement[] {
    const out: HTMLElement[] = [];

    if (!s.readOnly) {
      const textInput = el('input', {
        className: 'field',
        attrs: { type: 'text', placeholder: 'New task...' },
      });
      const dateInput = el('input', {
        className: 'field',
        attrs: { type: 'date', 'aria-label': 'Due date' },
      });
      const form = el(
        'form',
        {
          className: 'card',
          on: {
            submit: (ev) => {
              ev.preventDefault();
              const text = textInput.value.trim();
              if (!text) return;
              const due = dateInput.value;
              textInput.value = '';
              dateInput.value = '';
              void this.controller.addTask(text, due).catch((err) => this.controller.say((err as Error).message));
            },
          },
        },
        [
          el('h2', { className: 'card-title', text: 'Quick add task' }),
          textInput,
          el('div', { className: 'row' }, [
            dateInput,
            el('button', { className: 'btn btn-primary', text: 'Add task', attrs: { type: 'submit' } }),
          ]),
        ],
      );
      out.push(form);
    }

    const filters: [TaskFilter, string][] = [
      ['open', 'Open'],
      ['due', 'Due'],
      ['done', 'Done'],
      ['all', 'All'],
    ];
    const chipRow = el('div', { className: 'chips' });
    for (const [id, label] of filters) {
      chipRow.append(
        el('button', {
          className: this.taskFilter === id ? 'chip active' : 'chip',
          text: label,
          attrs: { type: 'button' },
          on: {
            click: () => {
              this.taskFilter = id;
              this.render();
            },
          },
        }),
      );
    }
    out.push(chipRow);

    const filtered = s.tasks.filter((t) => {
      if (this.taskFilter === 'open') return !t.done;
      if (this.taskFilter === 'due') return !t.done && !!t.due;
      if (this.taskFilter === 'done') return t.done;
      return true;
    });

    if (!filtered.length) {
      out.push(el('div', { className: 'card empty-state', text: 'No tasks match this filter.' }));
    } else {
      const list = el('div', { className: 'list' });
      for (const t of filtered.slice(0, 120)) list.append(this.renderTaskRow(t, s));
      out.push(list);
    }
    return out;
  }

  private renderNotesTab(s: Snapshot): HTMLElement[] {
    const out: HTMLElement[] = [];

    const searchInput = el('input', {
      className: 'field grow',
      attrs: { type: 'search', placeholder: 'Search notes or #tags...', value: this.searchQuery },
      on: {
        input: (ev) => {
          this.searchQuery = (ev.target as HTMLInputElement).value;
          this.renderNoteListOnly(s);
        },
      },
    });
    const topRow = el('div', { className: 'row' }, [
      searchInput,
      !s.readOnly &&
        el('button', {
          className: this.captureOpen ? 'btn btn-secondary btn-sm' : 'btn btn-primary btn-sm',
          text: this.captureOpen ? 'Close' : 'New note',
          attrs: { type: 'button' },
          on: {
            click: () => {
              this.captureOpen = !this.captureOpen;
              this.render();
            },
          },
        }),
    ]);
    out.push(topRow);

    if (this.captureOpen && !s.readOnly) {
      const titleInput = el('input', {
        className: 'field',
        attrs: { type: 'text', placeholder: 'Note title (leave blank for Inbox)' },
      });
      const bodyInput = el('textarea', {
        className: 'textarea',
        attrs: { placeholder: 'Write a quick note in Markdown...' },
      });
      const form = el(
        'form',
        {
          className: 'card',
          on: {
            submit: (ev) => {
              ev.preventDefault();
              const title = titleInput.value.trim();
              const body = bodyInput.value.trim();
              if (!title && !body) return;
              this.captureOpen = false;
              void this.controller
                .captureNote({ title, body })
                .then((p) => {
                  this.openNotePath = p;
                  this.controller.say(`Saved to ${p}.`);
                  this.render();
                })
                .catch((err) => this.controller.say((err as Error).message));
            },
          },
        },
        [
          el('h2', { className: 'card-title', text: 'New note or Inbox capture' }),
          titleInput,
          bodyInput,
          el('button', { className: 'btn btn-primary btn-full', text: 'Save note', attrs: { type: 'submit' } }),
        ],
      );
      out.push(form);
    }

    const listHost = el('div', { className: 'list', attrs: { 'data-notes-list': '1' } });
    this.fillNoteList(listHost, s);
    out.push(listHost);
    return out;
  }

  private renderNoteListOnly(s: Snapshot) {
    const listHost = this.root.querySelector<HTMLElement>('[data-notes-list]');
    if (!listHost) return;
    listHost.textContent = '';
    this.fillNoteList(listHost, s);
  }

  private fillNoteList(listHost: HTMLElement, s: Snapshot) {
    const hits = search(s.notes, this.searchQuery);
    if (!hits.length) {
      listHost.append(el('div', { className: 'card empty-state', text: this.searchQuery ? 'No notes matched your search.' : 'No notes synced yet.' }));
      return;
    }
    for (const n of hits.slice(0, 80)) {
      const snippet = stripFrontmatter(n.text).replace(/\s+/g, ' ').trim().slice(0, 140);
      listHost.append(
        el(
          'button',
          {
            className: 'note-row',
            attrs: { type: 'button' },
            on: {
              click: () => {
                this.openNotePath = n.path;
                this.render();
              },
            },
          },
          [
            el('div', { className: 'row' }, [
              el('span', { className: 'note-row-title grow', text: n.title }),
              n.pending && el('span', { className: 'pill pill-warn', text: 'Queued' }),
            ]),
            snippet && el('span', { className: 'note-row-snippet', text: snippet }),
          ],
        ),
      );
    }
  }

  private renderNoteReader(note: NoteRec, s: Snapshot): HTMLElement {
    const rendered = renderMarkdown(note.text, {
      readOnly: s.readOnly,
      onToggleTask: (ev) => {
        if (s.readOnly) return;
        void this.controller
          .toggleNoteCheckbox(note.path, ev.line, ev.text, ev.done)
          .catch((err) => this.controller.say((err as Error).message));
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
    });

    const wrap = el('section', { className: 'note-reader' }, [
      el('div', { className: 'row' }, [
        el(
          'button',
          {
            className: 'btn btn-secondary btn-sm',
            attrs: { type: 'button' },
            on: {
              click: () => {
                this.openNotePath = null;
                this.render();
              },
            },
          },
          [svgIcon(ICONS.back, 'tab-icon'), el('span', { text: 'Back' })],
        ),
        el('div', { className: 'note-path grow', text: note.path }),
        !s.readOnly &&
          el(
            'button',
            {
              className: 'btn btn-primary btn-sm',
              attrs: { type: 'button', 'data-edit-note': '1' },
              on: { click: () => this.startEditing(note) },
            },
            [svgIcon(ICONS.edit, 'md-check-icon'), el('span', { text: 'Edit' })],
          ),
      ]),
      el('article', { className: 'card' }, [
        el('div', { className: 'card-header' }, [
          el('h2', { className: 'note-title-heading', text: note.title }),
          note.pending && el('span', { className: 'pill pill-warn', text: 'Queued' }),
        ]),
        rendered,
      ]),
    ]);

    if (!s.readOnly) {
      const input = el('input', {
        className: 'field grow',
        attrs: { type: 'text', placeholder: 'Add line to this note...' },
      });
      wrap.append(
        el(
          'form',
          {
            className: 'row',
            on: {
              submit: (ev) => {
                ev.preventDefault();
                const val = input.value.trim();
                if (!val) return;
                input.value = '';
                void this.controller.append(note.path, [`- ${val}`]).catch((err) => this.controller.say((err as Error).message));
              },
            },
          },
          [input, el('button', { className: 'btn btn-secondary btn-sm', text: 'Add line', attrs: { type: 'submit' } })],
        ),
      );
    }
    return wrap;
  }

  private renderNoteEditor(note: NoteRec): HTMLElement {
    const textarea = el('textarea', {
      className: 'editor-textarea',
      attrs: {
        'data-note-editor': '1',
        'aria-label': `Edit ${note.title}`,
        placeholder: 'Write in Markdown...',
      },
      on: {
        input: (ev) => {
          this.editDraft = (ev.target as HTMLTextAreaElement).value;
        },
      },
    });
    textarea.value = this.editDraft;

    const toolbar = el(
      'div',
      { className: 'editor-toolbar', attrs: { role: 'toolbar', 'aria-label': 'Markdown formatting' } },
      FORMAT_TOOLS.map((tool) =>
        el('button', {
          className: 'editor-tool-btn',
          text: tool.label,
          attrs: { type: 'button', title: tool.title, 'aria-label': tool.title },
          on: {
            click: () => {
              const res = applyFormatAction(
                textarea.value,
                textarea.selectionStart,
                textarea.selectionEnd,
                tool.action,
              );
              textarea.value = res.value;
              this.editDraft = res.value;
              textarea.focus();
              textarea.setSelectionRange(res.selectionStart, res.selectionEnd);
            },
          },
        }),
      ),
    );

    const saveBtn = el('button', {
      className: 'btn btn-primary btn-sm',
      text: this.editSaving ? 'Saving...' : 'Save',
      attrs: { type: 'button', 'data-save-note': '1' },
      on: { click: () => void this.saveEditing() },
    });
    saveBtn.disabled = this.editSaving;

    const cardChildren: (Node | false)[] = [
      el('div', { className: 'card-header' }, [
        el('h2', { className: 'note-title-heading', text: note.title }),
        el('span', { className: 'pill', text: 'Markdown' }),
      ]),
    ];

    if (this.editFrontmatter) {
      const details = el('details', { className: 'editor-fm-details' }, [
        el('summary', {
          text: `YAML properties preserved (${this.editFieldCount} ${this.editFieldCount === 1 ? 'field' : 'fields'})`,
        }),
        el('pre', { className: 'editor-fm-preview', text: this.editFrontmatter.trim() }),
      ]);
      cardChildren.push(details);
    }

    cardChildren.push(toolbar, textarea);

    return el('section', { className: 'note-reader' }, [
      el('div', { className: 'row' }, [
        el('button', {
          className: 'btn btn-secondary btn-sm',
          text: 'Cancel',
          attrs: { type: 'button' },
          on: { click: () => this.cancelEditing() },
        }),
        el('div', { className: 'note-path grow', text: note.path }),
        saveBtn,
      ]),
      el('article', { className: 'card editor-card' }, cardChildren),
    ]);
  }

  private renderChannelsTab(s: Snapshot): HTMLElement[] {
    const chState = s.channels;
    if (chState.activeChannelId) {
      const channel = chState.channels.find((c) => c.id === chState.activeChannelId);
      if (channel) return [this.renderActiveChannel(channel, s)];
    }

    const out: HTMLElement[] = [];
    const wsLabel =
      chState.wsState === 'connected'
        ? chState.onlineCount > 0 ? `Live (${chState.onlineCount} online)` : 'Live'
        : chState.wsState === 'connecting'
          ? 'Connecting...'
          : chState.offlineCache
            ? 'Offline cache'
            : 'Disconnected';
    const dotClass = `channel-status-dot ${chState.wsState}`;

    const headerCard = el('section', { className: 'card' }, [
      el('div', { className: 'card-header' }, [
        el('div', { className: 'row' }, [
          el('span', { className: dotClass }),
          el('h2', { className: 'card-title', text: s.activeVault?.team?.name ?? 'Team Channels' }),
          el('span', { className: 'pill', text: wsLabel }),
        ]),
        el('button', {
          className: 'btn btn-secondary btn-sm',
          text: chState.loading ? 'Loading...' : 'Refresh',
          attrs: { type: 'button' },
          on: { click: () => void this.controller.refreshChannels() },
        }),
      ]),
      el('p', {
        className: 'small muted',
        text: 'Messages are end-to-end encrypted with your Team Space key ring.',
      }),
    ]);

    if (chState.error) {
      headerCard.append(el('div', { className: 'banner banner-error', text: chState.error }));
    }

    if (!chState.channels.length) {
      headerCard.append(
        el('div', {
          className: 'empty-state',
          text: chState.loading
            ? 'Loading encrypted channels...'
            : 'No team channels yet. Create one in Ironleaf on desktop.',
        }),
      );
    } else {
      const list = el('div', { className: 'list' });
      for (const ch of chState.channels) {
        const prefix = ch.kind === 'dm' ? '@' : '#';
        list.append(
          el(
            'button',
            {
              className: 'channel-row',
              attrs: { type: 'button' },
              on: {
                click: () => {
                  this.channelReplyTo = null;
                  void this.controller.openChannel(ch.id);
                },
              },
            },
            [
              el('div', { className: 'channel-row-meta' }, [
                el('span', { className: 'channel-name', text: `${prefix}${ch.name}` }),
                ch.topic && el('span', { className: 'channel-topic', text: ch.topic }),
              ]),
              ch.unreadCount > 0 && el('span', { className: 'pill pill-ok', text: String(ch.unreadCount) }),
            ],
          ),
        );
      }
      headerCard.append(list);
    }
    out.push(headerCard);
    return out;
  }

  private renderActiveChannel(channel: TeamChannel, s: Snapshot): HTMLElement {
    const chState = s.channels;
    const messages = chState.messagesByChannel[channel.id] ?? [];
    const hasMore = Boolean(chState.hasMoreByChannel[channel.id]);
    const prefix = channel.kind === 'dm' ? '@' : '#';

    const wrap = el('section', { className: 'channel-view' }, [
      el('div', { className: 'row' }, [
        el(
          'button',
          {
            className: 'btn btn-secondary btn-sm',
            attrs: { type: 'button' },
            on: {
              click: () => {
                this.channelReplyTo = null;
                void this.controller.openChannel(null);
              },
            },
          },
          [svgIcon(ICONS.back, 'tab-icon'), el('span', { text: 'Channels' })],
        ),
        el('div', { className: 'grow' }, [
          el('div', { className: 'row' }, [
            el('span', { className: `channel-status-dot ${chState.wsState}` }),
            el('span', { className: 'card-title', text: `${prefix}${channel.name}` }),
          ]),
          channel.topic && el('div', { className: 'note-path', text: channel.topic }),
        ]),
        el('button', {
          className: 'btn btn-secondary btn-sm',
          text: 'Refresh',
          attrs: { type: 'button' },
          on: { click: () => void this.controller.openChannel(channel.id) },
        }),
      ]),
    ]);

    if (chState.offlineCache) {
      wrap.append(
        el('div', {
          className: 'banner banner-warn',
          text: 'Showing cached messages offline. Live updates resume when reconnected.',
        }),
      );
    }

    if (hasMore) {
      wrap.append(
        el('button', {
          className: 'btn btn-secondary btn-sm btn-full',
          text: 'Load earlier messages',
          attrs: { type: 'button' },
          on: { click: () => void this.controller.loadMoreChannelMessages(channel.id) },
        }),
      );
    }

    const feed = el('div', { className: 'list' });
    if (!messages.length) {
      feed.append(
        el('div', {
          className: 'card empty-state',
          text: chState.loading ? 'Decrypting messages...' : 'No messages in this channel yet.',
        }),
      );
    } else {
      for (const msg of messages) {
        feed.append(this.renderChannelMessage(channel.id, msg, s));
      }
    }
    wrap.append(feed);

    // Respect strict read-only viewer role: hide composer completely for viewers.
    if (!s.readOnly) {
      const composer = el('form', {
        className: 'channel-composer',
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
              .catch((err) => this.controller.say((err as Error).message))
              .finally(() => {
                this.channelSending = false;
                this.render();
              });
          },
        },
      });

      if (this.channelReplyTo) {
        composer.append(
          el('div', { className: 'reply-banner' }, [
            el('span', { text: `Replying to ${this.channelReplyTo.senderName}: ${this.channelReplyTo.preview}` }),
            el('button', {
              className: 'btn btn-sm',
              text: 'Cancel',
              attrs: { type: 'button' },
              on: {
                click: () => {
                  this.channelReplyTo = null;
                  this.render();
                },
              },
            }),
          ]),
        );
      }

      const input = el('input', {
        className: 'field grow',
        attrs: {
          type: 'text',
          'data-focus-id': 'channel-draft',
          placeholder: s.online ? `Message ${prefix}${channel.name}...` : 'Reconnect to send encrypted messages...',
          value: this.channelDraft,
        },
        on: {
          input: (ev) => {
            this.channelDraft = (ev.target as HTMLInputElement).value;
          },
        },
      });
      input.disabled = !s.online || this.channelSending;

      const sendBtn = el(
        'button',
        {
          className: 'btn btn-primary btn-sm',
          attrs: { type: 'submit', 'aria-label': 'Send message' },
        },
        [svgIcon(ICONS.send, 'md-check-icon'), el('span', { text: this.channelSending ? 'Sending' : 'Send' })],
      );
      sendBtn.disabled = !s.online || this.channelSending;

      composer.append(el('div', { className: 'row' }, [input, sendBtn]));
      wrap.append(composer);
    }

    return wrap;
  }

  private renderChannelMessage(channelId: string, msg: DecryptedChannelMessage, s: Snapshot): HTMLElement {
    const card = el('article', { className: 'msg-card' }, [
      el('div', { className: 'msg-header' }, [
        el('div', { className: 'row' }, [
          el('span', { className: 'msg-sender', text: msg.senderName }),
          msg.pinned && el('span', { className: 'pill pill-ok', text: 'Pinned' }),
          Boolean(msg.parentId) && el('span', { className: 'pill', text: 'Reply' }),
        ]),
        el('span', { className: 'msg-time', text: formatMessageTime(msg.createdAt) }),
      ]),
    ]);

    if (msg.deletedAt) {
      card.append(el('div', { className: 'msg-deleted', text: 'Message deleted' }));
      return card;
    }

    if (msg.decryptError) {
      card.append(el('div', { className: 'msg-deleted', text: msg.body }));
    } else {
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

    // Reactions row + reply action (viewers see existing reactions read-only and no reaction/reply controls).
    const showControls = !s.readOnly;
    if (msg.reactions.length || showControls) {
      const actions = el('div', { className: 'msg-actions' });
      for (const r of msg.reactions) {
        if (showControls) {
          actions.append(
            el('button', {
              className: r.mine ? 'reaction-btn mine' : 'reaction-btn',
              text: `${r.emoji} ${r.count}`,
              attrs: { type: 'button', 'aria-pressed': String(r.mine), 'aria-label': `Toggle ${r.emoji} reaction` },
              on: {
                click: () => {
                  void this.controller
                    .toggleChannelReaction(channelId, msg.id, r.emoji)
                    .catch((err) => this.controller.say((err as Error).message));
                },
              },
            }),
          );
        } else {
          actions.append(el('span', { className: 'reaction-btn', text: `${r.emoji} ${r.count}` }));
        }
      }

      if (showControls) {
        for (const emoji of QUICK_REACTIONS) {
          if (msg.reactions.some((r) => r.emoji === emoji)) continue;
          actions.append(
            el('button', {
              className: 'reaction-quick',
              text: emoji,
              attrs: { type: 'button', 'aria-label': `React with ${emoji}` },
              on: {
                click: () => {
                  void this.controller
                    .toggleChannelReaction(channelId, msg.id, emoji)
                    .catch((err) => this.controller.say((err as Error).message));
                },
              },
            }),
          );
        }
        if (!msg.parentId) {
          actions.append(
            el('button', {
              className: 'btn btn-ghost btn-sm',
              text: msg.replyCount > 0 ? `Reply (${msg.replyCount})` : 'Reply',
              attrs: { type: 'button' },
              on: {
                click: () => {
                  this.channelReplyTo = {
                    id: msg.id,
                    senderName: msg.senderName,
                    preview: msg.body.slice(0, 60),
                  };
                  this.render();
                },
              },
            }),
          );
        }
      }
      card.append(actions);
    }

    return card;
  }

  private renderRecordTab(s: Snapshot): HTMLElement[] {
    const out: HTMLElement[] = [];

    if (this.recError) {
      out.push(el('div', { className: 'banner banner-error', text: this.recError }));
    }

    const stage = el('section', { className: 'card recorder-stage' });
    const titleInput = el('input', {
      className: 'field',
      attrs: {
        type: 'text',
        placeholder: 'Meeting title (optional)',
        value: this.recTitle,
      },
      on: {
        input: (ev) => {
          this.recTitle = (ev.target as HTMLInputElement).value;
        },
      },
    });
    titleInput.disabled = s.readOnly || this.recSaving;

    const timer = el('div', { className: 'rec-timer', text: formatElapsed(this.recElapsedMs), attrs: { 'data-rec-timer': '1' } });
    const statusText =
      this.recSaving
        ? 'Encrypting and queuing recording...'
        : this.recState === 'recording'
          ? 'Recording offline-ready audio. Tap stop to queue for PC write-up.'
          : this.recState === 'paused'
            ? 'Recording paused.'
            : s.readOnly
              ? 'Switch to an editable vault or space to record meetings.'
              : 'One tap records a meeting offline into Phone recordings/. Your PC writes up minutes and tasks when synced.';

    const mainBtn = el(
      'button',
      {
        className: this.recState === 'recording' ? 'rec-btn live' : 'rec-btn',
        attrs: {
          type: 'button',
          'aria-label': this.recState === 'idle' ? 'Start recording' : 'Stop and save recording',
        },
        on: {
          click: () => {
            if (this.recState === 'idle') void this.startRecording();
            else void this.stopAndQueueRecording();
          },
        },
      },
      [svgIcon(this.recState === 'idle' ? ICONS.record : ICONS.stop, 'tab-icon')],
    );
    mainBtn.disabled = s.readOnly || this.recSaving;

    stage.append(titleInput, timer, mainBtn, el('p', { className: 'small muted', text: statusText }));

    if (this.recState !== 'idle') {
      stage.append(
        el('div', { className: 'row' }, [
          el('button', {
            className: 'btn btn-secondary btn-sm',
            text: this.recState === 'paused' ? 'Resume' : 'Pause',
            attrs: { type: 'button' },
            on: {
              click: () => {
                if (this.recState === 'paused') this.recorder.resume();
                else this.recorder.pause();
                this.render();
              },
            },
          }),
          el('button', {
            className: 'btn btn-danger btn-sm',
            text: 'Discard',
            attrs: { type: 'button' },
            on: {
              click: () => {
                this.recorder.cancel();
                this.recElapsedMs = 0;
                this.recState = 'idle';
                this.render();
              },
            },
          }),
        ]),
      );
    }
    out.push(stage);

    const queueCard = el('section', { className: 'card' }, [
      el('h2', { className: 'card-title', text: `Phone recordings (${s.recordings.length})` }),
    ]);
    if (!s.recordings.length) {
      queueCard.append(el('div', { className: 'empty-state', text: 'No phone recordings queued in this vault yet.' }));
    } else {
      const list = el('div', { className: 'list' });
      for (const r of s.recordings.slice(0, 20)) {
        const badge = r.pending
          ? 'Pending upload'
          : r.state === 'done'
            ? 'Written up'
            : r.state === 'writing'
              ? 'Writing up on PC'
              : 'Waiting for PC';
        const pillClass = r.state === 'done' ? 'pill pill-ok' : 'pill pill-warn';
        list.append(
          el(
            'button',
            {
              className: 'note-row',
              attrs: { type: 'button' },
              on: {
                click: () => {
                  this.openNotePath = r.note;
                  this.render();
                },
              },
            },
            [
              el('div', { className: 'row' }, [
                el('span', { className: 'note-row-title grow', text: r.title }),
                el('span', { className: pillClass, text: badge }),
              ]),
              el('span', { className: 'small muted', text: `${r.date} (${Math.max(1, Math.round(r.ms / 60_000))} min)` }),
            ],
          ),
        );
      }
      queueCard.append(list);
    }
    out.push(queueCard);
    return out;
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

  private renderVaultTab(s: Snapshot): HTMLElement[] {
    const out: HTMLElement[] = [];

    const statusCard = el('section', { className: 'card' }, [
      el('div', { className: 'card-header' }, [
        el('div', {}, [
          el('h2', { className: 'card-title', text: s.activeVault?.name ?? 'Active vault' }),
          el('div', { className: 'small muted', text: s.email || 'Signed in' }),
        ]),
        el('button', {
          className: 'btn btn-primary btn-sm',
          text: s.status === 'syncing' ? 'Syncing...' : 'Sync now',
          attrs: { type: 'button' },
          on: { click: () => void this.controller.syncNow() },
        }),
      ]),
      el('div', { className: 'row-wrap small muted' }, [
        el('span', { text: `Last sync: ${formatSyncTime(s.lastSync)}` }),
        el('span', { text: `Notes: ${s.notes.length}` }),
        el('span', { text: `Queued changes: ${s.waiting}` }),
      ]),
      s.status === 'signed-out' &&
        el('button', {
          className: 'btn btn-primary btn-full',
          text: 'Sign in again',
          attrs: { type: 'button' },
          on: { click: () => void this.controller.signIn() },
        }),
    ]);
    out.push(statusCard);

    const spacesCard = el('section', { className: 'card' }, [
      el('div', { className: 'card-header' }, [
        el('h2', { className: 'card-title', text: 'Personal vault & Team Spaces' }),
        el('button', {
          className: 'btn btn-secondary btn-sm',
          text: 'Refresh',
          attrs: { type: 'button' },
          on: { click: () => void this.controller.refreshChoices() },
        }),
      ]),
    ]);
    const list = el('div', { className: 'list' });
    for (const c of s.choices) {
      const isCurrent = s.activeVault?.id === c.id;
      list.append(this.renderSpaceItem(c, isCurrent, () => void this.controller.selectVault(c)));
    }
    if (!s.choices.length) {
      list.append(el('div', { className: 'empty-state', text: 'Tap Refresh while online to load your Team Spaces.' }));
    }
    spacesCard.append(list);

    if (s.accountDeviceId) {
      spacesCard.append(
        el('div', { className: 'small muted' }, [
          el('div', { text: 'This phone device ID (for Team Space key sharing):' }),
          el('div', { className: 'mono', text: s.accountDeviceId }),
        ]),
      );
    }
    out.push(spacesCard);

    // Paid-only Web Push Alerts card (shown only when GET /api/v1/notifications/push-key returns 200 { publicKey })
    if (s.push.available) {
      const switchBtn = el(
        'button',
        {
          className: 'switch',
          attrs: {
            type: 'button',
            role: 'switch',
            'aria-checked': String(s.push.enabled),
            'aria-label': 'Enable push alerts for @mentions',
          },
          on: {
            click: () => void this.controller.setPushEnabled(!s.push.enabled),
          },
        },
        [el('span', { className: 'switch-thumb' })],
      );
      switchBtn.disabled = s.push.busy || !s.push.supported;

      const alertsCard = el('section', { className: 'card' }, [
        el('h2', { className: 'card-title', text: 'Alerts' }),
        el('div', { className: 'switch-row' }, [
          el('div', { className: 'grow' }, [
            el('div', { className: 'note-row-title', text: 'Enable push alerts for @mentions' }),
            el('div', {
              className: 'small muted',
              text: !s.push.supported
                ? 'Install Ironleaf to your home screen in a push-capable browser to receive alerts.'
                : s.push.enabled
                  ? 'Active on this phone via Web Push.'
                  : 'Receive instant alerts when a teammate mentions you.',
            }),
          ]),
          switchBtn,
        ]),
        s.push.error && el('div', { className: 'banner banner-error', text: s.push.error }),
      ]);
      out.push(alertsCard);
    }

    // Appearance Light/Dark/System switch
    const themeCard = el('section', { className: 'card' }, [
      el('h2', { className: 'card-title', text: 'Appearance' }),
      el(
        'div',
        { className: 'segmented', attrs: { role: 'group', 'aria-label': 'Colour theme' } },
        (['system', 'light', 'dark'] as ThemeChoice[]).map((mode) =>
          el('button', {
            className: this.theme === mode ? 'segmented-btn active' : 'segmented-btn',
            text: mode === 'system' ? 'System' : mode === 'light' ? 'Light' : 'Dark',
            attrs: { type: 'button', 'aria-pressed': String(this.theme === mode) },
            on: { click: () => this.setTheme(mode) },
          }),
        ),
      ),
    ]);
    out.push(themeCard);

    const secCard = el('section', { className: 'card' }, [
      el('h2', { className: 'card-title', text: 'This phone' }),
      el('div', { className: 'row-wrap' }, [
        el('button', {
          className: 'btn btn-secondary grow',
          text: 'Lock phone',
          attrs: { type: 'button' },
          on: { click: () => void this.controller.lock() },
        }),
        el('button', {
          className: 'btn btn-danger grow',
          text: 'Remove from phone',
          attrs: { type: 'button' },
          on: {
            click: () => {
              if (typeof confirm === 'undefined' || confirm('Remove all cached encrypted data and sign out on this phone?')) {
                void this.controller.forget();
              }
            },
          },
        }),
      ]),
    ]);
    out.push(secCard);

    return out;
  }

  private renderSpaceItem(c: VaultChoice, active: boolean, onClick: () => void): HTMLElement {
    const subtext =
      c.kind === 'team'
        ? c.team?.wrap
          ? `${c.team.name} (${roleLabel(c.team.role)})`
          : `${c.team?.name ?? 'Team'} (${roleLabel(c.team?.role)}) / Waiting for key`
        : 'Personal end-to-end encrypted vault';

    const badge =
      active
        ? el('span', { className: 'pill pill-ok', text: 'Active' })
        : c.kind === 'team'
          ? el('span', {
              className: c.team?.role === 'viewer' ? 'pill pill-warn' : 'pill',
              text: roleLabel(c.team?.role),
            })
          : el('span', { className: 'pill', text: 'Personal' });

    return el(
      'button',
      {
        className: active ? 'space-item active' : 'space-item',
        attrs: { type: 'button' },
        on: { click: onClick },
      },
      [
        el('div', { className: 'space-item-info' }, [
          el('span', { className: 'space-item-name', text: c.name }),
          el('span', { className: 'small muted', text: subtext }),
        ]),
        badge,
      ],
    );
  }

  private renderTabBar(s: Snapshot): HTMLElement {
    const isTeam = s.activeVault?.kind === 'team';
    const tabs: [TabId, string][] = isTeam
      ? [
          ['today', 'Today'],
          ['tasks', 'Tasks'],
          ['notes', 'Notes'],
          ['channels', 'Channels'],
          ['record', 'Record'],
          ['vault', 'Vault'],
        ]
      : [
          ['today', 'Today'],
          ['tasks', 'Tasks'],
          ['notes', 'Notes'],
          ['record', 'Record'],
          ['vault', 'Vault'],
        ];

    return el('nav', { className: 'tabbar', attrs: { 'aria-label': 'Primary' } }, [
      el(
        'div',
        { className: isTeam ? 'tabbar-inner tabbar-6' : 'tabbar-inner tabbar-5' },
        tabs.map(([id, label]) =>
          el(
            'button',
            {
              className: this.tab === id ? 'tab-btn active' : 'tab-btn',
              attrs: { type: 'button', 'aria-current': this.tab === id ? 'page' : 'false' },
              on: {
                click: () => {
                  this.openNotePath = null;
                  this.editingNotePath = null;
                  this.tab = id;
                  this.render();
                },
              },
            },
            [
              svgIcon(ICONS[id]!),
              el('span', { text: label }),
              id === 'channels' && s.channelsUnread > 0 &&
                el('span', { className: 'tab-badge', text: s.channelsUnread > 99 ? '99+' : String(s.channelsUnread) }),
            ],
          ),
        ),
      ),
    ]);
  }
}
