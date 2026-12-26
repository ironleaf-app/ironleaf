// How a value reads in a view: a day as a day, a state with its square, a share as a short rule, a tag or a link that
// opens what it names.

import type { ReactNode } from 'react';
import { dayLabel } from '../../../../../shared/days';
import { isFault } from '../../../../../shared/formula';
import { plainText } from '../../../../../shared/plain-text';
import { readDate, valueText } from '../../../../../shared/views';
import { meetingTimeWords } from '../../../../../shared/work-meetings';
import * as A from '../../../state/actions';
import { Meter } from '../../kit/parts';
import { saidTitle } from '../../work/notes';
import { briefly } from '../../kit/words';

/** "Fri 24 Oct", with its time when one is written. */
export function dayOf(v: unknown): string | null {
  const d = readDate(v);
  if (!d) return null;
  const time = /(\d{2}:\d{2})/.exec(d.time)?.[1];
  return `${dayLabel(new Date(`${d.iso}T12:00:00`))}${time ? `, ${meetingTimeWords(time) || 'midnight'}` : ''}`;
}

/** A name as it is said, never "2026-12-17 Roast check": its day comes after it where nothing beside it gives one. */
export function nameOf(title: string, dated?: boolean): string {
  const day = dated ? undefined : /^\d{4}-\d{2}-\d{2}(?=[ _-]+\S)/.exec(title)?.[0];
  return day ? `${saidTitle(title)}, ${dayOf(day)}` : saidTitle(title);
}

/** A value the view worked out: a fault is a mark with its reason. */
export function worked(v: unknown): ReactNode {
  if (isFault(v)) return <span className="d-late" title={v.reason}>Can’t be worked out</span>;
  if (v === null || v === undefined || v === '' || v === false) return null;
  if (v === true) return 'Yes';
  if (typeof v === 'number') return v.toLocaleString('en-AU');
  if (Array.isArray(v)) return v.map((x) => valueText(x)).filter(Boolean).join(', ') || null;
  const s = String(v).trim();
  const day = /^\d{4}-\d{2}-\d{2}/.test(s) ? dayOf(s) : null;
  return day ? <span className="d-when">{day}</span> : plainText(s);
}

export type StatusTone = 'ok' | 'info' | 'warn' | 'danger' | 'neutral';
const STATUS_FIELD = /^(?:formula\.)?(?:status|stage|state|priority|health|phase|outcome|result)$/i;
export const isStatusField = (field: string): boolean => STATUS_FIELD.test(field);
const SAYS: Record<Exclude<StatusTone, 'neutral'>, string> = {
  ok: 'done|complete|completed|approved|active|paid|shipped|resolved|passed|ready|on track',
  info: 'in progress|doing|review|in review|working|open|planned|scheduled',
  warn: 'waiting|pending|on hold|paused|draft|due soon|todo|to do|backlog|medium',
  danger: 'blocked|overdue|late|failed|urgent|cancelled|canceled|rejected|high|at risk',
};
const TONES = new Map(Object.entries(SAYS).flatMap(([tone, words]) => words.split('|').map((w) => [w, tone as StatusTone] as const)));

/** A share of the whole, from "75%" or a number in a field that says it is one. */
export function detectProgressCell(value: unknown, field: string, formula = ''): number | null {
  const said = typeof value === 'string' ? /^\s*(\d+(?:\.\d+)?)\s*%\s*$/.exec(value)?.[1] : undefined;
  const n = said !== undefined ? Number(said) : typeof value === 'number' && (/\bpercent\s*\(/i.test(formula) || /progress|complet|percent|pct|%/i.test(field)) ? value : NaN;
  return n >= 0 && n <= 100 ? Math.round(n * 10) / 10 : null;
}

/** A row past its day is kept as "Overdue", which saved views filter on. The word a person reads is late. */
export const lateWord = (label: string): string => (label === 'Overdue' ? 'Late' : label);

/** Where something stands, and whether that is good news. */
export function detectStatusCell(value: unknown, field: string, worked = false): { label: string; tone: StatusTone } | null {
  const label = typeof value === 'string' ? value.trim() : '';
  if (!label || label.length > 32) return null;
  const known = TONES.get(label.toLowerCase()) ?? TONES.get(label.toLowerCase().split(/[\s:/-]+/)[0]);
  return isStatusField(field) || (worked && known) ? { label: lateWord(label), tone: known ?? 'neutral' } : null;
}
const SQUARE: Record<StatusTone, string | undefined> = { ok: 'ok', info: undefined, warn: 'warn', danger: 'bad', neutral: undefined };

/** Words as written: [[a link]] by its name, a path to a file by the file's own. */
const LINK = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g;
const FILE = /^[^\s\\/][^\n]*\/([^/\n]+)\.(canvas|md|pdf|base|view\.json)$/i;
export const unlink = (s: string): string => s.replace(LINK, (_m, to: string, as?: string) => as ?? to.split('/').pop()!);

const Go = ({ to, title, go }: { to: ReactNode; title: string; go(where: ReturnType<typeof A.whereOf>): void }) => (
  <button type="button" className="rc-go" tabIndex={-1} title={title} onClick={(e) => (e.stopPropagation(), go(A.whereOf(e)))}>{to}</button>
);

/** One word or a list of them: tags and links open what they name, the rest are words. */
export function said(value: unknown, tags?: boolean): ReactNode {
  const all = (Array.isArray(value) ? value.flat(3) : [value]).map(valueText).filter(Boolean);
  if (!all.length) return null;
  const one = (raw: string): ReactNode => {
    const link = /^\[\[([^\]|#]+)/.exec(raw)?.[1];
    const file = FILE.exec(raw);
    if (tags) return <Go to={raw.replace(/^#/, '')} title={`Everything tagged ${raw.replace(/^#/, '')}`} go={(where) => A.openTag(raw.replace(/^#/, ''), where)} />;
    if (link) return <Go to={saidTitle(unlink(raw))} title={`Open ${unlink(raw)}`} go={(where) => void A.openLink(link, undefined, where)} />;
    if (file) return <Go to={file[1]} title={raw} go={(where) => A.openPath(raw, { where })} />;
    if (/^https?:\/\/\S+$/i.test(raw)) return <Go to={raw.replace(/^https?:\/\/(www\.)?|\/$/gi, '')} title={raw} go={() => window.open(raw, '_blank')} />;
    return unlink(raw);
  };
  return all.length === 1 ? one(all[0]) : <span className="rc-list">{all.map((raw, i) => <span key={i}>{one(raw)}</span>)}</span>;
}

/** A state or a share, drawn so it can be read down a column. */
export function standing(value: unknown, field: string, formula?: string): ReactNode {
  const share = detectProgressCell(value, field, formula);
  if (share !== null) return <Meter done={share} of={100} say={`${share}%`} />;
  const s = detectStatusCell(value, field, !!formula);
  return s && <span className="d-state" data-tone={SQUARE[s.tone]} title={s.label.length > 48 ? s.label : undefined}>{((w) => w.charAt(0).toUpperCase() + w.slice(1))(briefly(s.label, 48))}</span>;
}
