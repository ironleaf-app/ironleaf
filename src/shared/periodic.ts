// Week, month and year notes (3.1, 9 Dec 2026; features list item 9): the same pattern as the day note, a level up.
// Each period has a folder, a name format and a template (Settings › Home cards › Today, beside the day note). The week
// note opens from Today's week strip, the month note from the month calendar, and all three from Commands. Templates get
// {{week}}, {{month}}, {{year}} and {{days}} (links to the period's day notes) on top of the usual {{date}} and {{title}}.
// No library and no time zones: local days, weeks from Monday (ISO weeks), as the week strip counts them.

import { formatDate } from './dates';

export type Period = 'week' | 'month' | 'year';
export const PERIODS: readonly Period[] = ['week', 'month', 'year'];

export interface PeriodSetting {
  folder: string;
  format: string;
  template: string;
}

/** The defaults: Weekly/2026-W50, Monthly/2026-12, Yearly/2026. */
export const PERIOD_DEFAULTS: Record<Period, PeriodSetting> = {
  week: { folder: 'Weekly', format: 'GGGG-[W]ww', template: '' },
  month: { folder: 'Monthly', format: 'YYYY-MM', template: '' },
  year: { folder: 'Yearly', format: 'YYYY', template: '' },
};

/** The words people see for each period. */
export const PERIOD_WORDS: Record<Period, { one: string; title: string; command: string }> = {
  week: { one: 'week', title: 'Week notes', command: 'Open this week’s note' },
  month: { one: 'month', title: 'Month notes', command: 'Open this month’s note' },
  year: { one: 'year', title: 'Year notes', command: 'Open this year’s note' },
};

/** The prefs keys each period keeps its folder, format and template under. */
export const PERIOD_KEYS: Record<Period, { folder: 'weeklyFolder' | 'monthlyFolder' | 'yearlyFolder'; format: 'weeklyFormat' | 'monthlyFormat' | 'yearlyFormat'; template: 'weeklyTemplate' | 'monthlyTemplate' | 'yearlyTemplate' }> = {
  week: { folder: 'weeklyFolder', format: 'weeklyFormat', template: 'weeklyTemplate' },
  month: { folder: 'monthlyFolder', format: 'monthlyFormat', template: 'monthlyTemplate' },
  year: { folder: 'yearlyFolder', format: 'yearlyFormat', template: 'yearlyTemplate' },
};

export const isPeriod = (v: unknown): v is Period => v === 'week' || v === 'month' || v === 'year';

/** The first day of the period a day is in (a week starts on Monday). */
export function periodStart(period: Period, d: Date): Date {
  if (period === 'year') return new Date(d.getFullYear(), 0, 1);
  if (period === 'month') return new Date(d.getFullYear(), d.getMonth(), 1);
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

/** Every day in the period a day is in, first to last. */
export function periodDays(period: Period, d: Date): Date[] {
  const start = periodStart(period, d);
  const end = period === 'week' ? new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7) : period === 'month' ? new Date(start.getFullYear(), start.getMonth() + 1, 1) : new Date(start.getFullYear() + 1, 0, 1);
  const out: Date[] = [];
  for (let x = new Date(start); x < end; x = new Date(x.getFullYear(), x.getMonth(), x.getDate() + 1)) out.push(x);
  return out;
}

/** The ISO week number of a day (1–53). */
export function weekNumber(d: Date): number {
  return Number(formatDate('w', d));
}

/** A file stub that names a period note itself ('2026-W50', '2026-12', '2026'): the week, month or year it holds. */
export function periodStubTitle(name: string): Period | null {
  const n = String(name ?? '').trim();
  if (/^\d{4}-W\d{1,2}$/.test(n)) return 'week';
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(n)) return 'month';
  if (/^\d{4}$/.test(n)) return 'year';
  return null;
}

// A period note's friendly first heading ('Week 50, 2026' over '2026-W50'), when its body's first line is one:
// the page then shows that heading once instead of the stub and the heading. Front matter and fences skipped,
// as the reader's own stripping does. The line number lets Live hide it too.
export function friendlyPeriodLine(text: string, stub: string): { head: string; line: number } | null {
  if (!periodStubTitle(stub)) return null;
  const lines = String(text ?? '').split('\n');
  let i = 0;
  if (lines[0]?.trim() === '---') {
    const end = lines.findIndex((l, n) => n > 0 && /^(---|\.\.\.)\s*$/.test(l));
    if (end > 0) i = end + 1;
  }
  let fence = false;
  for (; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(```|~~~)/.test(line)) {
      fence = !fence;
      continue;
    }
    if (fence || !line.trim()) continue;
    const head = /^#[ \t]+(.+?)[ \t]*#*[ \t]*\r?$/.exec(line)?.[1]?.trim() ?? '';
    if (!head) return null;
    // Stub and heading match when only case and marks differ ('2026-W50' is '# 2026-W50'): then the page's own
    // title already says it.
    const bare = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    return bare(head) === bare(stub) ? null : { head, line: i };
  }
  return null;
}

/** A period's note name, as its format writes it. The week is named from its Monday, so GGGG and ww agree. */
export function periodName(period: Period, d: Date, format: string): string {
  const f = format.trim() || PERIOD_DEFAULTS[period].format;
  return formatDate(f, period === 'week' ? periodStart('week', d) : d).replace(/[\\/:*?"<>|]/g, '-').trim() || formatDate(PERIOD_DEFAULTS[period].format, d);
}

/** Where a period's note lives: folder/name.md. */
export function periodPath(period: Period, d: Date, s: Partial<PeriodSetting>): string {
  const folder = (s.folder ?? PERIOD_DEFAULTS[period].folder).trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const name = periodName(period, d, s.format ?? '');
  return `${folder ? `${folder}/` : ''}${name}.md`;
}

/** A period's own words for templates: {{week}} "Week 50, 2026", {{month}} "December 2026", {{year}} "2026", and
 *  {{days}} the period's day notes as links, one a line (the week's seven; a month's or year's left as written: too many). */
export function fillPeriodVars(text: string, period: Period, d: Date, dayNote: (day: Date) => string): string {
  const start = periodStart(period, d);
  const vars: Record<string, string> = {
    week: `Week ${weekNumber(start)}, ${formatDate('GGGG', start)}`,
    month: formatDate('MMMM YYYY', d),
    year: formatDate('YYYY', d),
  };
  if (period === 'week') vars.days = periodDays('week', d).map((day) => `- [[${dayNote(day)}|${formatDate('dddd D MMM', day)}]]`).join('\n');
  if (period === 'month') vars.days = periodDays('month', d).filter((day) => day.getDay() === 1).map((day) => `- [[${dayNote(day)}|Week of ${formatDate('D MMM', day)}]]`).join('\n');
  return text.replace(/\{\{\s*(week|month|year|days)\s*\}\}/gi, (whole, key: string) => vars[key.toLowerCase()] ?? whole);
}

/** What a new period note starts with when no template is set: a heading and a few places to plan in. */
export function starterPeriodNote(period: Period, d: Date, dayNote: (day: Date) => string): string {
  const head = period === 'week' ? '# {{week}}\n\n## Focus\n\n- \n\n## Days\n\n{{days}}\n\n## Looking back\n\n' : period === 'month' ? '# {{month}}\n\n## Goals\n\n- \n\n## Weeks\n\n{{days}}\n\n## Looking back\n\n' : '# {{year}}\n\n## Themes\n\n- \n\n## Looking back\n\n';
  return fillPeriodVars(head, period, d, dayNote);
}

/** A period setting tidied: a folder with forward slashes, a format no longer than 60, a template path. */
export function cleanPeriodSetting(raw: unknown, fallback: PeriodSetting): PeriodSetting {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const text = (v: unknown, max: number, fb: string) => (typeof v === 'string' && v.length <= max && !/[\u0000-\u001f]/.test(v) ? v.trim() : fb);
  const folder = text(r.folder, 200, fallback.folder).replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  return { folder: folder.split('/').some((p) => p === '..') ? fallback.folder : folder, format: text(r.format, 60, fallback.format) || fallback.format, template: text(r.template, 300, fallback.template) };
}
