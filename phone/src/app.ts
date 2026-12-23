// SPDX-License-Identifier: AGPL-3.0-or-later
// Ironleaf Phone PWA shell: mobile-first 5-tab companion (Today, Tasks, Notes, Record, Vault / Sync) with
// Personal Vaults and Team Spaces, viewer read-only enforcement, offline meeting recorder queued into
// `Phone recordings/`, and XSS-safe DOM rendering (never using innerHTML for note content).

import { Controller, type Snapshot, type VaultChoice } from './controller';
import { search, type NoteRec } from './model';
import { formatElapsed, PhoneAudioRecorder, type RecorderState } from './recorder';
import type { VaultTask } from '../../src/shared/tasks';

export type TabId = 'today' | 'tasks' | 'notes' | 'record' | 'vault';
type TaskFilter = 'open' | 'due' | 'done' | 'all';
type ThemeChoice = 'system' | 'dark' | 'light';

const THEME_KEY = 'il.phone.theme';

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

function svgIcon(paths: string[], className = 'tab-icon', viewBox = '0 0 24 24'): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.9');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  if (className) svg.setAttribute('class', className);
  for (const d of paths) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
  }
  return svg;
}

function brandMark(size = 26): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'brand-mark');
  const rect = document.createElementNS(SVG_NS, 'rect');
  rect.setAttribute('width', '64');
  rect.setAttribute('height', '64');
  rect.setAttribute('rx', '16');
  rect.setAttribute('fill', '#357553');
  const leaf = document.createElementNS(SVG_NS, 'path');
  leaf.setAttribute('d', 'M46 16C33 17 22 26 19 41C18 45 19 48 20 50C23 51 26 51 30 50C44 47 50 35 49 20C49 18 48 16 46 16Z');
  leaf.setAttribute('fill', '#7CC197');
  const vein = document.createElementNS(SVG_NS, 'path');
  vein.setAttribute('d', 'M44 19C35 23 27 32 21 47');
  vein.setAttribute('stroke', '#15181C');
  vein.setAttribute('stroke-width', '3.5');
  vein.setAttribute('stroke-linecap', 'round');
  vein.setAttribute('fill', 'none');
  svg.append(rect, leaf, vein);
  return svg;
}

const ICONS: Record<string, string[]> = {
  today: ['M8 2v4', 'M16 2v4', 'M3 10h18', 'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z'],
  tasks: ['M9 11l3 3L22 4', 'M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11'],
  notes: ['M4 19.5A2.5 2.5 0 0 1 6.5 17H20', 'M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z'],
  record: ['M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z', 'M19 10v2a7 7 0 0 1-14 0v-2', 'M12 19v3', 'M8 22h8'],
  vault: ['M21 12a9 9 0 0 1-9 9m9-9a9 9 0 0 0-9-9m9 9H3m9 9a9 9 0 0 1-9-9m9 9c1.66 0 3-4.03 3-9s-1.34-9-3-9m0 18c-1.66 0-3-4.03-3-9s1.34-9 3-9'],
  check: ['M5 13l4 4L19 7'],
  back: ['M19 12H5', 'M12 19l-7-7 7-7'],
  stop: ['M6 6h12v12H6z'],
  pause: ['M9 5h2v14H9z', 'M13 5h2v14h-2z'],
  play: ['M7 5l12 7-12 7V5z'],
  sync: ['M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8', 'M3 3v5h5', 'M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16', 'M16 16h5v5'],
};

function stripFrontmatter(md: string): string {
  return md.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
}

/** Renders Markdown safely into DOM elements (zero innerHTML on untrusted content). */
function renderMarkdownSafe(md: string): HTMLElement {
  const wrap = el('div', { className: 'md-body' });
  const lines = stripFrontmatter(md).replace(/\r\n/g, '\n').split('\n');
  let inCode = false;
  let codeLines: string[] = [];

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      if (inCode) {
        wrap.append(el('pre', { text: codeLines.join('\n') }));
        codeLines = [];
        inCode = false;
      } else {
        inCode = true;
      }
      continue;
    }
    if (inCode) {
      codeLines.push(line);
      continue;
    }
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('### ')) {
      wrap.append(el('h3', { text: trimmed.slice(4) }));
    } else if (trimmed.startsWith('## ')) {
      wrap.append(el('h2', { text: trimmed.slice(3) }));
    } else if (trimmed.startsWith('# ')) {
      wrap.append(el('h1', { text: trimmed.slice(2) }));
    } else if (trimmed.startsWith('> ')) {
      wrap.append(el('blockquote', { text: trimmed.slice(2) }));
    } else {
      wrap.append(el('p', { text: line }));
    }
  }
  if (inCode && codeLines.length) {
    wrap.append(el('pre', { text: codeLines.join('\n') }));
  }
  if (!wrap.childNodes.length) {
    wrap.append(el('p', { className: 'muted', text: 'This note is empty.' }));
  }
  return wrap;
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

export class PhoneApp {
  private tab: TabId = 'today';
  private taskFilter: TaskFilter = 'open';
  private searchQuery = '';
  private openNotePath: string | null = null;
  private captureOpen = false;
  private recTitle = '';
  private recElapsedMs = 0;
  private recState: RecorderState = 'idle';
  private recError = '';
  private recSaving = false;
  private theme: ThemeChoice = 'system';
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
    this.controller.subscribe(() => this.render());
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

  async mount(): Promise<void> {
    this.render();
    await this.controller.start();
  }

  render(): void {
    const s = this.controller.s;
    this.root.textContent = '';

    if (s.phase !== 'open') {
      this.root.append(this.renderAuthPhase(s));
      return;
    }

    const shell = el('div', { className: 'shell' }, [
      this.renderTopbar(s),
      this.renderMain(s),
      this.renderTabBar(),
    ]);
    this.root.append(shell);
  }

  private renderAuthPhase(s: Snapshot): HTMLElement {
    const screen = el('div', { className: 'auth-screen' });
    const hero = el('div', { className: 'auth-hero' }, [
      brandMark(44),
      el('h1', { text: 'Ironleaf' }),
    ]);
    screen.append(hero);

    if (s.problem) {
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

    if (s.phase === 'signin') {
      screen.append(
        el('p', {
          className: 'muted',
          text: 'End-to-end encrypted notes, tasks, Team Spaces, and offline meeting recording.',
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

  private renderTopbar(s: Snapshot): HTMLElement {
    const statusLabel =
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

    const pillClass =
      s.status === 'problem' || s.status === 'signed-out'
        ? 'pill pill-danger'
        : s.status === 'offline' || !s.online || s.waiting
          ? 'pill pill-warn'
          : 'pill pill-ok';

    const titleMap: Record<TabId, string> = {
      today: 'Today',
      tasks: 'Tasks',
      notes: 'Notes',
      record: 'Record',
      vault: 'Vault & Sync',
    };

    return el('header', { className: 'topbar' }, [
      el('div', { className: 'topbar-title' }, [
        brandMark(26),
        el('h1', { text: titleMap[this.tab] }),
        s.activeVault && el('span', { className: 'space-chip', text: s.activeVault.name }),
      ]),
      el('button', {
        className: pillClass,
        text: statusLabel,
        attrs: { type: 'button', 'aria-label': 'Sync status' },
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
          text: 'View-only Team Space. You can read notes and search offline; editing and recording are disabled.',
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

    // Daily note card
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

    // Due tasks card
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

    // Today's meetings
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
      [t.done ? svgIcon(ICONS.check, 'tab-icon') : null],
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

    // Quick-add task with due date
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

    // Filter chips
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
      attrs: { type: 'search', placeholder: 'Search notes...', value: this.searchQuery },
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
          text: this.captureOpen ? 'Close' : 'Capture',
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
        attrs: { placeholder: 'Write a quick note...' },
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
                  this.controller.say(`Saved to ${p}.`);
                })
                .catch((err) => this.controller.say((err as Error).message));
            },
          },
        },
        [
          el('h2', { className: 'card-title', text: 'Quick capture' }),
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
        el('div', { className: 'small muted grow', text: note.path }),
      ]),
      el('article', { className: 'card' }, [
        el('h2', { className: 'card-title', text: note.title }),
        renderMarkdownSafe(note.text),
      ]),
    ]);

    if (!s.readOnly) {
      const input = el('input', {
        className: 'field grow',
        attrs: { type: 'text', placeholder: 'Append a line to this note...' },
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
          [input, el('button', { className: 'btn btn-primary btn-sm', text: 'Append', attrs: { type: 'submit' } })],
        ),
      );
    }
    return wrap;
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
          el(
            'button',
            {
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
            },
          ),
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

    // Recent phone recordings queue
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

    // Status & Sync Now card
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

    // Vaults & Team Spaces selector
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

    // Appearance
    const themeCard = el('section', { className: 'card' }, [
      el('h2', { className: 'card-title', text: 'Appearance' }),
      el(
        'div',
        { className: 'chips' },
        (['system', 'dark', 'light'] as ThemeChoice[]).map((mode) =>
          el('button', {
            className: this.theme === mode ? 'chip active' : 'chip',
            text: mode === 'system' ? 'System' : mode === 'dark' ? 'Graphite Dark' : 'Warm Paper Light',
            attrs: { type: 'button' },
            on: { click: () => this.setTheme(mode) },
          }),
        ),
      ),
    ]);
    out.push(themeCard);

    // Device security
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
          : `${c.team?.name ?? 'Team'} (${roleLabel(c.team?.role)}) · Waiting for key`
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

  private renderTabBar(): HTMLElement {
    const tabs: [TabId, string][] = [
      ['today', 'Today'],
      ['tasks', 'Tasks'],
      ['notes', 'Notes'],
      ['record', 'Record'],
      ['vault', 'Vault'],
    ];
    return el('nav', { className: 'tabbar', attrs: { 'aria-label': 'Primary' } }, [
      el(
        'div',
        { className: 'tabbar-inner' },
        tabs.map(([id, label]) =>
          el(
            'button',
            {
              className: this.tab === id ? 'tab-btn active' : 'tab-btn',
              attrs: { type: 'button', 'aria-current': this.tab === id ? 'page' : 'false' },
              on: {
                click: () => {
                  this.openNotePath = null;
                  this.tab = id;
                  this.render();
                },
              },
            },
            [svgIcon(ICONS[id]!), el('span', { text: label })],
          ),
        ),
      ),
    ]);
  }
}
