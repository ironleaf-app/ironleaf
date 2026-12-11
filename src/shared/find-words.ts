// Finding things by the words people use (setups, 11 Dec 2026): what people call things, and the
// command that does it. Plain data, no window: the palette (components/Modals.tsx) reads it, and the
// tests read it too. Commands owned by other workers (new-board, new-whiteboard, open-team, start-team,
// join-team) may not exist yet: entries naming them stay, and the palette skips ids it has no command
// for, quietly.

export interface FindWord {
  /** Other words for it, with common misspellings. Lower case, one word or a short phrase. */
  words: string[];
  /** The command that does it (state/commands.ts). */
  command: string;
}

export const FIND_WORDS: FindWord[] = [
  { words: ['kanban', 'kanben', 'kanaban'], command: 'new-view-board' },
  { words: ['kanban'], command: 'new-board' },
  { words: ['board', 'boards'], command: 'new-view-board' },
  { words: ['whiteboard', 'whitebord', 'whitebaord'], command: 'new-whiteboard' },
  { words: ['team', 'teams'], command: 'open-team' },
  { words: ['team', 'teams'], command: 'shared-spaces' },
  { words: ['invite', 'invites', 'inviting'], command: 'open-team' },
  { words: ['start a team', 'create a team', 'new team'], command: 'start-team' },
  { words: ['join a team', 'join team', 'join'], command: 'join-team' },
  { words: ['sso', 'sign in', 'signin', 'sign-in', 'log in', 'login', 'log-in'], command: 'account-sign-in' },
  { words: ['what can it do', 'help', 'features', 'abilities'], command: 'abilities' },
  { words: ['dashboard', 'dashboards', 'dashbord', 'dashbaord'], command: 'dashboards' },
  { words: ['dashboard', 'dashboards'], command: 'build-dashboard' },
  { words: ['chart', 'charts'], command: 'build-dashboard' },
  { words: ['chart', 'charts'], command: 'records-new' },
  { words: ['calendar', 'calender', 'calander', 'calenders'], command: 'new-view-calendar' },
  { words: ['gantt', 'gant', 'gannt'], command: 'timeline' },
  { words: ['timeline'], command: 'timeline' },
  { words: ['crm'], command: 'people' },
  { words: ['crm'], command: 'starter-template' },
  { words: ['client', 'clients'], command: 'people' },
  { words: ['client', 'clients'], command: 'records-people' },
  { words: ['task', 'tasks', 'taks', 'todo', 'todos', 'to-do', 'to do', 'tudu'], command: 'tasks' },
  { words: ['reminder', 'reminders', 'remider'], command: 'plan-my-day' },
  { words: ['meeting', 'meetings', 'meating', 'meetting'], command: 'meetings' },
  { words: ['meeting', 'meetings'], command: 'new-meeting' },
  { words: ['record', 'recording'], command: 'record-meeting' },
  { words: ['form', 'forms'], command: 'new-view' },
  { words: ['invoice', 'invoices', 'invoce', 'invoicing'], command: 'starter-template' },
  { words: ['setup', 'set up', 'starter kit'], command: 'biz-setup' },
  { words: ['backup', 'backups', 'bakup'], command: 'export-everything' },
  { words: ['backup', 'backups'], command: 'recovery' },
  { words: ['sync', 'syncing'], command: 'export-everything' },
  { words: ['share', 'sharing'], command: 'shared-spaces' },
  { words: ['share', 'sharing'], command: 'publish' },
  { words: ['export', 'exporting'], command: 'export-everything' },
  { words: ['export', 'exporting'], command: 'export-pdf' },
  { words: ['pdf'], command: 'open-pdf' },
  { words: ['pdf'], command: 'export-pdf' },
  { words: ['import', 'importing'], command: 'import' },
  { words: ['import', 'importing', 'spreadsheet', 'csv'], command: 'import-csv' },
];

/** The command ids matching plain words (every word typed must match an entry's word, or a phrase). */
export function findCommandsByWords(query: string): string[] {
  const q = query.toLowerCase().replace(/[-_]/g, ' ').trim();
  if (!q) return [];
  const parts = q.split(/\s+/);
  const out: string[] = [];
  for (const entry of FIND_WORDS) {
    const hit = entry.words.some((word) => {
      const w = word.toLowerCase();
      if (w.includes(' ')) return q.includes(w);
      return parts.some((p) => p === w || (w.length >= 4 && p.startsWith(w)) || (p.length >= 4 && w.startsWith(p)));
    });
    if (hit && !out.includes(entry.command)) out.push(entry.command);
  }
  return out;
}

/** The matched ids that exist here (others, from other workers, wait quietly until they land). */
export function matchFindCommands(query: string, known: readonly string[]): string[] {
  const has = new Set(known);
  return findCommandsByWords(query).filter((id) => has.has(id));
}
