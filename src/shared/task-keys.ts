// Keyboard triage on the Tasks list (3.1, 9 Dec 2026): one key per move, so a list of thirty late tasks is sorted
// in a minute without the mouse. j and k (or the arrows) move, x or Space ticks it done, s snoozes it to tomorrow,
// m moves it to next Monday, t brings it to today, d opens its day menu, Enter opens it. Pure: the list's own
// handler (views/TasksView.tsx) maps the action to the same writes the row's menu uses.

export type TaskKeyAction = 'down' | 'up' | 'tick' | 'snooze' | 'monday' | 'today' | 'day';

/** What a key press on a task row means, or null when the key is not one of the list's (modifiers mean another
 *  shortcut: Ctrl+K, Alt+arrows and the like pass through untouched). */
export function taskKeyAction(key: string, mods: { ctrl?: boolean; meta?: boolean; alt?: boolean } = {}): TaskKeyAction | null {
  if (mods.ctrl || mods.meta || mods.alt) return null;
  switch (key) {
    case 'ArrowDown':
    case 'j':
      return 'down';
    case 'ArrowUp':
    case 'k':
      return 'up';
    case ' ':
    case 'x':
    case 'X':
      return 'tick';
    case 's':
    case 'S':
      return 'snooze';
    case 'm':
    case 'M':
      return 'monday';
    case 't':
    case 'T':
      return 'today';
    case 'd':
    case 'D':
      return 'day';
    default:
      return null;
  }
}

/** The day a triage key moves a task to, from today (YYYY-MM-DD, local). Snooze is tomorrow; Monday is the next
 *  Monday after today (a Monday's own Monday is a week on, never today). */
export function triageDay(action: 'snooze' | 'monday' | 'today', today: string): string {
  const [y, m, d] = today.split('-').map(Number);
  const at = new Date(y, m - 1, d);
  if (action === 'snooze') at.setDate(at.getDate() + 1);
  else if (action === 'monday') at.setDate(at.getDate() + (((8 - at.getDay()) % 7) || 7));
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
}

/** The keys as the list's hint reads them, in the order a person learns them. */
export const TASK_KEY_HINTS: { keys: string[]; words: string }[] = [
  { keys: ['j', 'k'], words: 'move' },
  { keys: ['x'], words: 'done' },
  { keys: ['s'], words: 'tomorrow' },
  { keys: ['m'], words: 'next Monday' },
  { keys: ['t'], words: 'today' },
  { keys: ['d'], words: 'pick a day' },
  { keys: ['Enter'], words: 'open' },
];
