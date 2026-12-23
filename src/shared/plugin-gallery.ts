// SPDX-License-Identifier: AGPL-3.0-or-later
// Curated 1-click offline first-party Plugin Gallery for Ironleaf Plugin API v2.
// Every entry carries a validated PluginManifest (`plugin.json`) and sandbox-safe
// script (`plugin.js`) using only the audited Ironleaf plugin API (no network,
// no filesystem escapes, no Private notes or Secrets access).

import type { PluginManifest } from './plugins';

export type PluginGalleryCategory = 'Productivity' | 'Meetings' | 'Writing' | 'Practices';

export const PLUGIN_GALLERY_CATEGORIES: readonly ('All' | PluginGalleryCategory)[] = [
  'All',
  'Productivity',
  'Meetings',
  'Writing',
  'Practices',
];

export interface GalleryPluginEntry {
  id: string;
  name: string;
  version: string;
  category: PluginGalleryCategory;
  summary: string;
  highlights: string[];
  author: string;
  offline: true;
  manifest: PluginManifest;
  script: string;
}

export interface GalleryPluginStatus {
  id: string;
  name: string;
  version: string;
  category: PluginGalleryCategory;
  summary: string;
  highlights: string[];
  author: string;
  offline: true;
  permissions: PluginManifest['permissions'];
  installed: boolean;
  enabled: boolean;
  installedVersion?: string;
}

const FOCUS_TIMER_SCRIPT = `// Focus timer: starts a structured 25/5 focus block and appends completed logs to a Markdown note.
module.exports.activate = async (api) => {
  const getTarget = async () => {
    const preferred = String(api.getSetting('logNote') || 'Focus log.md').trim();
    const notes = await api.listNotes();
    const hit = notes.find((p) => p.toLowerCase() === preferred.toLowerCase());
    if (hit) return hit;
    return notes.find((p) => /focus|daily|journal|inbox/i.test(p)) || notes[0] || null;
  };
  const nowStamp = () => {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  };
  const summarize = async () => {
    const target = await getTarget();
    if (!target) return { count: 0, minutes: 0, target: null };
    const text = await api.readNote(target);
    const matches = text.match(/\\(\\d+\\s+min focus\\)/gi) || [];
    let minutes = 0;
    for (const m of matches) {
      const n = parseInt(m.replace(/[^0-9]/g, ''), 10);
      if (Number.isFinite(n)) minutes += n;
    }
    return { count: matches.length, minutes, target };
  };

  api.addCommand({ id: 'start-session', title: 'Start focus session' }, async () => {
    const work = Number(api.getSetting('workMinutes') || 25);
    const rest = Number(api.getSetting('breakMinutes') || 5);
    api.toast('Focus block started: ' + work + ' min work, then ' + rest + ' min break.');
  });

  api.addCommand({ id: 'log-session', title: 'Log completed focus session' }, async () => {
    const target = await getTarget();
    if (!target) {
      api.toast('Create a note such as Focus log.md first.');
      return;
    }
    const work = Number(api.getSetting('workMinutes') || 25);
    const existing = await api.readNote(target);
    const line = '- [' + nowStamp() + '] Completed focus session (' + work + ' min focus)';
    const next = existing.replace(/\\s*$/, '') + '\\n' + line + '\\n';
    await api.writeNote(target, next);
  });

  api.setCard(async () => {
    const stats = await summarize();
    const work = Number(api.getSetting('workMinutes') || 25);
    const rest = Number(api.getSetting('breakMinutes') || 5);
    return {
      title: 'Focus timer',
      subtitle: work + ' min focus / ' + rest + ' min break',
      rows: [
        { label: 'Logged sessions', value: String(stats.count), badge: stats.minutes + ' min' },
        ...(stats.target ? [{ label: 'Log note', value: stats.target, path: stats.target }] : []),
      ],
    };
  });
};
`;

const DAILY_STANDUP_SCRIPT = `// Daily standup builder: compiles Yesterday, Today, and Blockers from recent tasks across notes.
module.exports.activate = async (api) => {
  const gather = async () => {
    const maxItems = Math.max(1, Math.min(20, Number(api.getSetting('maxItems') || 6)));
    const paths = (await api.listNotes()).slice(0, 60);
    const done = [];
    const open = [];
    const blockers = [];
    for (const p of paths) {
      const text = await api.readNote(p);
      for (const line of text.split(/\\r?\\n/)) {
        const trimmed = line.trim();
        if (/^- \\[x\\]\\s+/i.test(trimmed) && done.length < maxItems) {
          done.push(trimmed.replace(/^- \\[x\\]\\s+/i, ''));
        } else if (/^- \\[ \\]\\s+/.test(trimmed)) {
          const item = trimmed.replace(/^- \\[ \\]\\s+/, '');
          if (/blocked|blocker|waiting on/i.test(item) && blockers.length < maxItems) {
            blockers.push(item);
          } else if (open.length < maxItems) {
            open.push(item);
          }
        }
      }
    }
    return { done, open, blockers, paths };
  };

  api.addCommand({ id: 'build-standup', title: 'Build daily standup summary' }, async () => {
    const { done, open, blockers, paths } = await gather();
    const preferred = String(api.getSetting('targetNote') || 'Daily standup.md').trim();
    const target = paths.find((p) => p.toLowerCase() === preferred.toLowerCase()) || paths[0];
    if (!target) {
      api.toast('Create a note first to hold your daily standup.');
      return;
    }
    const listOrNone = (arr) => (arr.length ? arr.map((x) => '- ' + x).join('\\n') : '- None noted');
    const block = [
      '',
      '## Daily standup',
      '',
      '### Yesterday',
      listOrNone(done),
      '',
      '### Today',
      listOrNone(open),
      '',
      '### Blockers',
      listOrNone(blockers),
      '',
    ].join('\\n');
    const existing = await api.readNote(target);
    await api.writeNote(target, existing.replace(/\\s*$/, '') + '\\n' + block);
  });

  api.setCard(async () => {
    const { done, open, blockers } = await gather();
    return {
      title: 'Daily standup',
      subtitle: 'Ready from your recent tasks',
      rows: [
        { label: 'Completed items', value: String(done.length) },
        { label: 'Open priorities', value: String(open.length) },
        { label: 'Blockers flagged', value: String(blockers.length), badge: blockers.length ? 'Attention' : 'Clear' },
      ],
    };
  });
};
`;

const WORD_READING_GOALS_SCRIPT = `// Word and reading goals: tracks vault word volume, reading duration, and daily writing target.
module.exports.activate = async (api) => {
  const measure = async () => {
    const paths = await api.listNotes();
    let totalWords = 0;
    let longestPath = '';
    let longestWords = 0;
    for (const p of paths) {
      const text = await api.readNote(p);
      const body = text.replace(/^---[\\s\\S]*?---\\r?\\n?/, '');
      const count = body.split(/\\s+/).filter(Boolean).length;
      totalWords += count;
      if (count > longestWords) {
        longestWords = count;
        longestPath = p;
      }
    }
    const wpm = Math.max(80, Number(api.getSetting('wordsPerMinute') || 220));
    const target = Math.max(50, Number(api.getSetting('dailyTarget') || 750));
    const readingMin = Math.max(1, Math.round(totalWords / wpm));
    const pct = Math.min(100, Math.round((totalWords / target) * 100));
    return { totalWords, noteCount: paths.length, readingMin, target, pct, longestPath, longestWords };
  };

  api.addCommand({ id: 'check-goals', title: 'Check word and reading goals' }, async () => {
    const m = await measure();
    api.toast(m.totalWords + ' words across ' + m.noteCount + ' notes (' + m.readingMin + ' min reading time).');
  });

  api.setCard(async () => {
    const m = await measure();
    return {
      title: 'Word and reading goals',
      subtitle: 'Target: ' + m.target + ' words',
      rows: [
        { label: 'Total words', value: String(m.totalWords), badge: m.pct + '%' },
        { label: 'Estimated reading time', value: m.readingMin + ' min' },
        ...(m.longestPath ? [{ label: 'Longest note', value: m.longestWords + ' words', path: m.longestPath }] : []),
      ],
    };
  });
};
`;

const CLIENT_TIME_LOG_SCRIPT = `// Client time log: appends start and stop billable time entries to a Markdown table.
module.exports.activate = async (api) => {
  const resolveLogNote = async () => {
    const preferred = String(api.getSetting('logNote') || 'Client time log.md').trim();
    const notes = await api.listNotes();
    return notes.find((p) => p.toLowerCase() === preferred.toLowerCase()) || notes[0] || null;
  };
  const hhmm = () => {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  };
  const isoDay = () => {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  };
  const ensureHeader = (text) => {
    if (/\\|\\s*Date\\s*\\|\\s*Client\\s*\\|/i.test(text)) return text;
    const head = '\\n| Date | Client | Start | End | Notes |\\n| --- | --- | --- | --- | --- |\\n';
    return text.replace(/\\s*$/, '') + '\\n' + head;
  };

  api.addCommand({ id: 'start-timer', title: 'Start billable time entry' }, async () => {
    const target = await resolveLogNote();
    if (!target) {
      api.toast('Create Client time log.md first.');
      return;
    }
    const client = String(api.getSetting('defaultClient') || 'General client').trim();
    const base = ensureHeader(await api.readNote(target));
    const row = '| ' + isoDay() + ' | ' + client + ' | ' + hhmm() + ' | In progress | Billable work |';
    await api.writeNote(target, base.replace(/\\s*$/, '') + '\\n' + row + '\\n');
  });

  api.addCommand({ id: 'stop-timer', title: 'Stop billable time entry' }, async () => {
    const target = await resolveLogNote();
    if (!target) {
      api.toast('Create Client time log.md first.');
      return;
    }
    const text = await api.readNote(target);
    if (!text.includes('| In progress |')) {
      api.toast('No active time entry found in ' + target + '.');
      return;
    }
    const updated = text.replace('| In progress |', '| ' + hhmm() + ' |');
    await api.writeNote(target, updated);
  });

  api.setCard(async () => {
    const target = await resolveLogNote();
    const rate = Number(api.getSetting('hourlyRate') || 220);
    if (!target) {
      return { title: 'Client time log', lines: ['Create Client time log.md to track billable hours.'] };
    }
    const text = await api.readNote(target);
    const rows = text.split(/\\r?\\n/).filter((l) => /^\\|\\s*\\d{4}-\\d{2}-\\d{2}\\s*\\|/.test(l));
    const active = rows.filter((l) => l.includes('| In progress |')).length;
    return {
      title: 'Client time log',
      subtitle: 'Rate: ' + rate + ' per hour',
      rows: [
        { label: 'Recorded entries', value: String(rows.length), badge: active ? 'Running' : 'Idle' },
        { label: 'Timesheet note', value: target, path: target },
      ],
    };
  });
};
`;

const MEETING_ACTION_EXTRACTOR_SCRIPT = `// Meeting action extractor: scans meeting notes for open action lines and formats a clean follow-up list.
module.exports.activate = async (api) => {
  const scanActions = async () => {
    const folder = String(api.getSetting('sourceFolder') || 'Meetings').trim().toLowerCase();
    const allNotes = await api.listNotes();
    const meetingNotes = allNotes.filter((p) => !folder || p.toLowerCase().includes(folder));
    const pool = meetingNotes.length ? meetingNotes : allNotes;
    const found = [];
    for (const p of pool.slice(0, 80)) {
      const text = await api.readNote(p);
      for (const line of text.split(/\\r?\\n/)) {
        const t = line.trim();
        if (/^- \\[ \\]\\s+/.test(t)) {
          found.push({ path: p, action: t.replace(/^- \\[ \\]\\s+/, '') });
        } else if (/^(?:action|follow up|next step)\\s*:/i.test(t)) {
          found.push({ path: p, action: t.replace(/^(?:action|follow up|next step)\\s*:/i, '').trim() });
        }
      }
    }
    return { found, allNotes };
  };

  api.addCommand({ id: 'extract-actions', title: 'Extract meeting actions' }, async () => {
    const { found, allNotes } = await scanActions();
    const preferred = String(api.getSetting('summaryNote') || 'Meeting follow-ups.md').trim();
    const target = allNotes.find((p) => p.toLowerCase() === preferred.toLowerCase()) || allNotes[0];
    if (!target) {
      api.toast('Create a note to store meeting follow-ups first.');
      return;
    }
    if (!found.length) {
      api.toast('No open meeting actions found.');
      return;
    }
    const lines = found.slice(0, 30).map((f) => '- [ ] ' + f.action + ' (' + f.path.replace(/\\.md$/i, '') + ')');
    const existing = await api.readNote(target);
    const next = existing.replace(/\\s*$/, '') + '\\n\\n## Meeting follow-ups\\n\\n' + lines.join('\\n') + '\\n';
    await api.writeNote(target, next);
  });

  api.setCard(async () => {
    const { found } = await scanActions();
    return {
      title: 'Meeting actions',
      subtitle: found.length + ' open action items',
      rows: found.slice(0, 5).map((f) => ({
        label: f.action.slice(0, 90),
        path: f.path,
      })),
    };
  });
};
`;

const TABLE_FORMATTER_SCRIPT = `// Table formatter: aligns Markdown pipe tables cleanly with consistent column padding.
module.exports.activate = async (api) => {
  const isPipeRow = (line) => /^\\s*\\|.*\\|\\s*$/.test(line);
  const isSeparator = (cells) => cells.every((c) => /^:?-{2,}:?$/.test(c));
  const splitRow = (line) => line.trim().replace(/^\\|/, '').replace(/\\|$/, '').split('|').map((c) => c.trim());

  const formatMarkdownTables = (text, padCells) => {
    const lines = text.split(/\\r?\\n/);
    const out = [];
    let tablesFormatted = 0;
    let i = 0;
    while (i < lines.length) {
      if (isPipeRow(lines[i]) && i + 1 < lines.length && isPipeRow(lines[i + 1]) && isSeparator(splitRow(lines[i + 1]))) {
        const block = [];
        while (i < lines.length && isPipeRow(lines[i])) {
          block.push(splitRow(lines[i]));
          i++;
        }
        const cols = Math.max(...block.map((r) => r.length));
        const widths = Array.from({ length: cols }, () => 3);
        for (let r = 0; r < block.length; r++) {
          if (r === 1) continue;
          for (let c = 0; c < cols; c++) {
            widths[c] = Math.max(widths[c], (block[r][c] || '').length);
          }
        }
        for (let r = 0; r < block.length; r++) {
          const cells = Array.from({ length: cols }, (_, c) => {
            const val = block[r][c] || '';
            if (r === 1) {
              const left = val.startsWith(':') ? ':' : '';
              const right = val.endsWith(':') ? ':' : '';
              const dashes = '-'.repeat(Math.max(3, widths[c] - left.length - right.length));
              return left + dashes + right;
            }
            return padCells ? val.padEnd(widths[c], ' ') : val;
          });
          out.push('| ' + cells.join(' | ') + ' |');
        }
        tablesFormatted++;
      } else {
        out.push(lines[i]);
        i++;
      }
    }
    return { text: out.join('\\n'), tablesFormatted };
  };

  api.addCommand({ id: 'format-tables', title: 'Format Markdown tables' }, async () => {
    const preferred = String(api.getSetting('targetNote') || '').trim();
    const padCells = api.getSetting('padCells') !== false;
    const notes = await api.listNotes();
    if (preferred) {
      const target = notes.find((p) => p.toLowerCase() === preferred.toLowerCase());
      if (!target) {
        api.toast('Could not find ' + preferred + '.');
        return;
      }
      const raw = await api.readNote(target);
      const res = formatMarkdownTables(raw, padCells);
      if (!res.tablesFormatted) {
        api.toast('No Markdown pipe tables found in ' + target + '.');
        return;
      }
      await api.writeNote(target, res.text);
      return;
    }
    let updated = 0;
    for (const p of notes.slice(0, 40)) {
      if (updated >= 10) break;
      const raw = await api.readNote(p);
      if (!/^\\s*\\|.+\\|\\s*$/m.test(raw)) continue;
      const res = formatMarkdownTables(raw, padCells);
      if (res.tablesFormatted > 0 && res.text !== raw) {
        await api.writeNote(p, res.text);
        updated++;
      }
    }
    if (!updated) {
      api.toast('All Markdown pipe tables are already aligned.');
    }
  });

  api.setCard(async () => {
    const notes = await api.listNotes();
    let count = 0;
    for (const p of notes.slice(0, 40)) {
      const t = await api.readNote(p);
      if (/^\\s*\\|.+\\|\\s*\\r?\\n\\s*\\|[\\s:|-]+\\|\\s*$/m.test(t)) count++;
    }
    return {
      title: 'Table formatter',
      rows: [{ label: 'Notes containing pipe tables', value: String(count) }],
    };
  });
};
`;

const DIAGRAM_TEMPLATES_SCRIPT = `// Diagram templates: inserts structured Mermaid architecture, sequence, and flowchart blocks.
module.exports.activate = async (api) => {
  const TEMPLATES = {
    Architecture: '\`\`\`mermaid\\nflowchart LR\\n  Client[Client app] --> Gateway[Local gateway]\\n  Gateway --> Vault[(Markdown vault)]\\n  Gateway --> Sync[Encrypted sync]\\n\`\`\`',
    Sequence: '\`\`\`mermaid\\nsequenceDiagram\\n  participant User\\n  participant App\\n  participant Vault\\n  User->>App: Capture note\\n  App->>Vault: Write Markdown atomically\\n  Vault-->>App: Confirmed\\n\`\`\`',
    Flowchart: '\`\`\`mermaid\\nflowchart TD\\n  Start([Start]) --> Review{Ready to publish?}\\n  Review -->|Yes| Ship[Release milestone]\\n  Review -->|No| Revise[Update draft]\\n  Revise --> Review\\n\`\`\`',
  };

  const insertDiagram = async (kind) => {
    const preferred = String(api.getSetting('targetNote') || 'Diagrams.md').trim();
    const notes = await api.listNotes();
    const target = notes.find((p) => p.toLowerCase() === preferred.toLowerCase()) || notes[0];
    if (!target) {
      api.toast('Create a note first to insert a diagram template.');
      return;
    }
    const existing = await api.readNote(target);
    const snippet = '\\n\\n## ' + kind + ' diagram\\n\\n' + (TEMPLATES[kind] || TEMPLATES.Architecture) + '\\n';
    await api.writeNote(target, existing.replace(/\\s*$/, '') + snippet);
  };

  api.addCommand({ id: 'insert-architecture', title: 'Insert architecture diagram' }, () => insertDiagram('Architecture'));
  api.addCommand({ id: 'insert-sequence', title: 'Insert sequence diagram' }, () => insertDiagram('Sequence'));
  api.addCommand({ id: 'insert-flowchart', title: 'Insert flowchart diagram' }, () => insertDiagram('Flowchart'));

  api.setCard(async () => {
    const notes = await api.listNotes();
    let blocks = 0;
    for (const p of notes.slice(0, 50)) {
      const t = await api.readNote(p);
      const matches = t.match(/\`\`\`mermaid/gi);
      if (matches) blocks += matches.length;
    }
    return {
      title: 'Diagram templates',
      subtitle: 'Mermaid architecture, sequence, and flowcharts',
      rows: [{ label: 'Diagrams across notes', value: String(blocks) }],
    };
  });
};
`;

const COMPLIANCE_CHECKLIST_SCRIPT = `// Compliance checklist starter: inserts Australian quarterly compliance and review checklists for practices.
module.exports.activate = async (api) => {
  const buildChecklist = (quarter, includeSmsf) => {
    const items = [
      '- [ ] Reconcile bank feeds and GST control accounts',
      '- [ ] Review BAS and IAS lodgement readiness with ATO deadlines',
      '- [ ] Verify PAYG withholding and STP payroll reconciliation',
      '- [ ] Confirm superannuation guarantee payments before cut-off',
      '- [ ] Archive client workpapers and signed engagement letters',
      '- [ ] Complete partner quality review and sign-off',
    ];
    if (includeSmsf) {
      items.push('- [ ] Check SMSF trustee minutes and annual audit workpapers');
    }
    return '\\n\\n## Quarterly compliance review (' + quarter + ')\\n\\n' + items.join('\\n') + '\\n';
  };

  api.addCommand({ id: 'insert-quarterly-checklist', title: 'Insert quarterly compliance checklist' }, async () => {
    const preferred = String(api.getSetting('targetNote') || 'Compliance checklist.md').trim();
    const quarter = String(api.getSetting('quarter') || 'Q1 (Jul to Sep)');
    const includeSmsf = Boolean(api.getSetting('includeSmsf'));
    const notes = await api.listNotes();
    const target = notes.find((p) => p.toLowerCase() === preferred.toLowerCase()) || notes[0];
    if (!target) {
      api.toast('Create Compliance checklist.md first.');
      return;
    }
    const existing = await api.readNote(target);
    await api.writeNote(target, existing.replace(/\\s*$/, '') + buildChecklist(quarter, includeSmsf));
  });

  api.setCard(async () => {
    const preferred = String(api.getSetting('targetNote') || 'Compliance checklist.md').trim();
    const notes = await api.listNotes();
    const target = notes.find((p) => p.toLowerCase() === preferred.toLowerCase());
    if (!target) {
      return {
        title: 'Compliance checklist',
        rows: [{ label: 'Status', value: 'Create Compliance checklist.md to track progress' }],
      };
    }
    const text = await api.readNote(target);
    const done = (text.match(/^- \\[x\\]/gim) || []).length;
    const open = (text.match(/^- \\[ \\]/gim) || []).length;
    return {
      title: 'Compliance checklist',
      subtitle: 'Australian quarterly practice review',
      rows: [
        { label: 'Completed checks', value: String(done) },
        { label: 'Remaining checks', value: String(open), badge: open === 0 && done > 0 ? 'Complete' : 'Open' },
        { label: 'Checklist note', value: target, path: target },
      ],
    };
  });
};
`;

export const PLUGIN_GALLERY: readonly GalleryPluginEntry[] = [
  {
    id: 'focus-timer',
    name: 'Focus timer',
    version: '1.0.0',
    category: 'Productivity',
    summary: 'Starts 25/5 focus blocks and appends completed sessions to a daily focus log note.',
    highlights: ['25/5 configurable work and break durations', 'Home card session counter', 'Appends cleanly with Undo'],
    author: 'Ironleaf first-party',
    offline: true,
    manifest: {
      id: 'focus-timer',
      name: 'Focus timer',
      version: '1.0.0',
      description: 'Starts 25/5 focus blocks and appends completed sessions to your focus log.',
      permissions: ['read-notes', 'write-notes'],
      apiVersion: 2,
      commands: [
        { id: 'start-session', name: 'Start focus session', description: 'Starts a 25/5 focus block with a status toast.' },
        { id: 'log-session', name: 'Log completed focus session', description: 'Appends a timestamped focus session entry to your focus log note.' },
      ],
      card: { id: 'focus-card', title: 'Focus timer' },
      settings: [
        { key: 'workMinutes', label: 'Focus duration (minutes)', kind: 'number', default: 25 },
        { key: 'breakMinutes', label: 'Break duration (minutes)', kind: 'number', default: 5 },
        { key: 'logNote', label: 'Focus log note', kind: 'text', default: 'Focus log.md' },
      ],
    },
    script: FOCUS_TIMER_SCRIPT,
  },
  {
    id: 'daily-standup',
    name: 'Daily standup builder',
    version: '1.0.0',
    category: 'Meetings',
    summary: 'Generates a Yesterday, Today, and Blockers summary from recent completed and open tasks.',
    highlights: ['Scans open and completed checkboxes', 'Surfaces flagged blockers', 'Appends clean Markdown headings'],
    author: 'Ironleaf first-party',
    offline: true,
    manifest: {
      id: 'daily-standup',
      name: 'Daily standup builder',
      version: '1.0.0',
      description: 'Generates Yesterday, Today, and Blockers standup notes from recent tasks.',
      permissions: ['read-notes', 'write-notes'],
      apiVersion: 2,
      commands: [
        { id: 'build-standup', name: 'Build daily standup summary', description: 'Appends Yesterday, Today, and Blockers to your standup note.' },
      ],
      card: { id: 'standup-card', title: 'Daily standup' },
      settings: [
        { key: 'targetNote', label: 'Standup note', kind: 'text', default: 'Daily standup.md' },
        { key: 'maxItems', label: 'Maximum items per section', kind: 'number', default: 6 },
      ],
    },
    script: DAILY_STANDUP_SCRIPT,
  },
  {
    id: 'word-reading-goals',
    name: 'Word and reading goals',
    version: '1.0.0',
    category: 'Writing',
    summary: 'Shows vault word count, estimated reading time, and daily writing target progress on Home.',
    highlights: ['Read-only vault scan', 'Custom reading speed and word target', 'Links directly to your longest note'],
    author: 'Ironleaf first-party',
    offline: true,
    manifest: {
      id: 'word-reading-goals',
      name: 'Word and reading goals',
      version: '1.0.0',
      description: 'Tracks word count, reading time, and daily writing target progress on Home.',
      permissions: ['read-notes'],
      apiVersion: 2,
      commands: [
        { id: 'check-goals', name: 'Check word and reading goals', description: 'Shows total words and reading time across notes.' },
      ],
      card: { id: 'goals-card', title: 'Word and reading goals' },
      settings: [
        { key: 'dailyTarget', label: 'Daily word target', kind: 'number', default: 750 },
        { key: 'wordsPerMinute', label: 'Reading speed (words per minute)', kind: 'number', default: 220 },
      ],
    },
    script: WORD_READING_GOALS_SCRIPT,
  },
  {
    id: 'client-time-log',
    name: 'Client time log',
    version: '1.0.0',
    category: 'Practices',
    summary: 'Starts and stops billable client time entries appended cleanly to a structured Markdown table.',
    highlights: ['Start and stop palette commands', 'Standard Markdown pipe table output', 'Configurable default client and hourly rate'],
    author: 'Ironleaf first-party',
    offline: true,
    manifest: {
      id: 'client-time-log',
      name: 'Client time log',
      version: '1.0.0',
      description: 'Starts and stops billable time entries appended to a structured Markdown table.',
      permissions: ['read-notes', 'write-notes'],
      apiVersion: 2,
      commands: [
        { id: 'start-timer', name: 'Start billable time entry', description: 'Appends a new in-progress row to your client time log.' },
        { id: 'stop-timer', name: 'Stop billable time entry', description: 'Closes the active time entry with the current end time.' },
      ],
      card: { id: 'time-log-card', title: 'Client time log' },
      settings: [
        { key: 'logNote', label: 'Time log note', kind: 'text', default: 'Client time log.md' },
        { key: 'defaultClient', label: 'Default client name', kind: 'text', default: 'General client' },
        { key: 'hourlyRate', label: 'Hourly rate', kind: 'number', default: 220 },
      ],
    },
    script: CLIENT_TIME_LOG_SCRIPT,
  },
  {
    id: 'meeting-action-extractor',
    name: 'Meeting action extractor',
    version: '1.0.0',
    category: 'Meetings',
    summary: 'Scans meeting notes for open action lines and compiles a clean follow-up summary.',
    highlights: ['Finds open checkboxes and action lines', 'Links each item back to its meeting note', 'Displays top open actions on Home'],
    author: 'Ironleaf first-party',
    offline: true,
    manifest: {
      id: 'meeting-action-extractor',
      name: 'Meeting action extractor',
      version: '1.0.0',
      description: 'Scans meeting notes for action lines and formats a clean follow-up summary.',
      permissions: ['read-notes', 'write-notes'],
      apiVersion: 2,
      commands: [
        { id: 'extract-actions', name: 'Extract meeting actions', description: 'Appends open meeting actions to your follow-up note.' },
      ],
      card: { id: 'meeting-actions-card', title: 'Meeting actions' },
      settings: [
        { key: 'sourceFolder', label: 'Meetings folder filter', kind: 'text', default: 'Meetings' },
        { key: 'summaryNote', label: 'Follow-up summary note', kind: 'text', default: 'Meeting follow-ups.md' },
      ],
    },
    script: MEETING_ACTION_EXTRACTOR_SCRIPT,
  },
  {
    id: 'table-formatter',
    name: 'Table formatter',
    version: '1.0.0',
    category: 'Writing',
    summary: 'Aligns and tidies Markdown pipe tables so columns stay crisp and readable in plain text.',
    highlights: ['Preserves column alignment markers', 'Pads cells evenly across columns', 'Works with full Undo'],
    author: 'Ironleaf first-party',
    offline: true,
    manifest: {
      id: 'table-formatter',
      name: 'Table formatter',
      version: '1.0.0',
      description: 'Aligns and tidies Markdown pipe tables in your notes.',
      permissions: ['read-notes', 'write-notes'],
      apiVersion: 2,
      commands: [
        { id: 'format-tables', name: 'Format Markdown tables', description: 'Aligns pipe tables in the target note.' },
      ],
      card: { id: 'table-card', title: 'Table formatter' },
      settings: [
        { key: 'targetNote', label: 'Target note (optional)', kind: 'text', default: '', hint: 'Leave blank to tidy the first note with a pipe table.' },
        { key: 'padCells', label: 'Pad columns evenly', kind: 'toggle', default: true },
      ],
    },
    script: TABLE_FORMATTER_SCRIPT,
  },
  {
    id: 'diagram-templates',
    name: 'Diagram templates',
    version: '1.0.0',
    category: 'Writing',
    summary: 'Inserts clean Mermaid architecture, sequence, and flowchart blocks ready for live rendering.',
    highlights: ['Architecture, sequence, and flowchart starters', 'Three dedicated palette commands', 'Counts diagrams across your vault'],
    author: 'Ironleaf first-party',
    offline: true,
    manifest: {
      id: 'diagram-templates',
      name: 'Diagram templates',
      version: '1.0.0',
      description: 'Inserts Mermaid architecture, sequence, and flowchart diagram blocks.',
      permissions: ['read-notes', 'write-notes'],
      apiVersion: 2,
      commands: [
        { id: 'insert-architecture', name: 'Insert architecture diagram', description: 'Inserts a left-to-right Mermaid architecture diagram block.' },
        { id: 'insert-sequence', name: 'Insert sequence diagram', description: 'Inserts a Mermaid sequence diagram block.' },
        { id: 'insert-flowchart', name: 'Insert flowchart diagram', description: 'Inserts a decision flowchart Mermaid block.' },
      ],
      card: { id: 'diagram-card', title: 'Diagram templates' },
      settings: [
        { key: 'targetNote', label: 'Target note', kind: 'text', default: 'Diagrams.md' },
        { key: 'style', label: 'Default diagram style', kind: 'select', default: 'Architecture', options: ['Architecture', 'Sequence', 'Flowchart'] },
      ],
    },
    script: DIAGRAM_TEMPLATES_SCRIPT,
  },
  {
    id: 'compliance-checklist',
    name: 'Compliance checklist starter',
    version: '1.0.0',
    category: 'Practices',
    summary: 'Inserts Australian quarterly compliance and review checklists covering BAS, IAS, PAYG, and STP.',
    highlights: ['Covers ATO quarterly lodgement steps', 'Optional SMSF audit checklist items', 'Live Home card completion counter'],
    author: 'Ironleaf first-party',
    offline: true,
    manifest: {
      id: 'compliance-checklist',
      name: 'Compliance checklist starter',
      version: '1.0.0',
      description: 'Inserts Australian quarterly compliance and review checklists for practices.',
      permissions: ['read-notes', 'write-notes'],
      apiVersion: 2,
      commands: [
        { id: 'insert-quarterly-checklist', name: 'Insert quarterly compliance checklist', description: 'Appends an Australian quarterly compliance review checklist.' },
      ],
      card: { id: 'compliance-card', title: 'Compliance checklist' },
      settings: [
        { key: 'targetNote', label: 'Checklist note', kind: 'text', default: 'Compliance checklist.md' },
        {
          key: 'quarter',
          label: 'Financial quarter',
          kind: 'select',
          default: 'Q1 (Jul to Sep)',
          options: ['Q1 (Jul to Sep)', 'Q2 (Oct to Dec)', 'Q3 (Jan to Mar)', 'Q4 (Apr to Jun)'],
        },
        { key: 'includeSmsf', label: 'Include SMSF review checks', kind: 'toggle', default: false },
      ],
    },
    script: COMPLIANCE_CHECKLIST_SCRIPT,
  },
];

export function findGalleryPlugin(id: string): GalleryPluginEntry | undefined {
  return PLUGIN_GALLERY.find((entry) => entry.id === id);
}
