// Shared connected-record list components used by NoteFoot and ListDetail: grouped records with icons,
// relative due dates, context-aware metadata and disclosure for long lists.

import { useState, type ReactNode } from 'react';
import { isoDay } from '../../../shared/days';
import { isFinished } from '../../../shared/finished';
import { stripDueMarks } from '../../../shared/hub';
import type { ConnectedGroup, ConnectedItem, VaultRecord } from '../../../shared/records';
import { extractAtMentions } from '../../../shared/today-count';
import { effectiveHealth, levelTone, readDate, shortDate, statusReading } from '../lib/projectLook';
import { saidTitle } from '../desk/work/notes';
import { cleanTaskWords } from './plan/plan';

const SHOWN = 5;
const DAY = 86400000;

/** A day as people read it, and how near it is ("Today", "Tomorrow", "3 days late", "Mon 26 Oct"). */
function dayWords(iso: string | undefined, open: boolean): { words: string; tone: 'bad' | 'warn' | 'none' } | null {
  const ms = readDate(iso);
  if (ms === null) return null;
  const today = new Date().setHours(0, 0, 0, 0);
  const days = Math.round((ms - today) / DAY);
  if (open && days < 0) return { words: -days === 1 ? '1 day late' : `${-days} days late`, tone: 'bad' };
  if (days === 0) return { words: 'Today', tone: open ? 'warn' : 'none' };
  if (days === 1) return { words: 'Tomorrow', tone: open ? 'warn' : 'none' };
  const d = new Date(ms);
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()];
  return { words: Math.abs(days) <= 6 ? `${wd} ${shortDate(ms)}` : shortDate(ms), tone: 'none' };
}

const isOpenRecord = (r: VaultRecord) => !r.done && !isFinished(r.status);

/** A status as a tone: structured state first, then the shared status reader. */
function statusTone(r: VaultRecord, value: string): 'ok' | 'warn' | 'bad' | 'none' {
  if (r.done || isFinished(r.status)) return 'ok';
  if (r.type === 'action' && r.due && isOpenRecord(r) && r.due < isoDay(new Date())) return 'bad';
  return statusReading(value).tone;
}

/** First-letter upper for standalone health and status labels. */
const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** What a row says under its name: who, when, its state, then how it connects. What the page itself is called isn't said
 *  again on it, nor a day in both places. */
function rowMeta(item: ConnectedItem, page = ''): { bits: { text: string; tone?: string }[]; why: string } {
  const r = item.record;
  const here = page.trim().toLowerCase();
  const notSelf = (who?: string) => !!who && who.trim().toLowerCase() !== here;
  const bits: { text: string; tone?: string }[] = [];
  const open = isOpenRecord(r);
  if (r.type === 'action') {
    if (r.done) bits.push({ text: 'Done', tone: 'ok' });
    if (notSelf(r.owner)) bits.push({ text: r.owner! });
    const d = dayWords(r.due, open);
    if (d) bits.push({ text: d.words, tone: d.tone });
    else if (r.when) bits.push({ text: `By ${r.when}` });
  } else if (r.type === 'milestone' || r.type === 'meeting' || r.type === 'decision') {
    const d = dayWords(r.date, r.type === 'milestone' && open && statusReading(r.status).state !== 'done');
    if (d) bits.push({ text: d.words, tone: r.type === 'milestone' ? d.tone : 'none' });
    if (r.status) bits.push({ text: cap(r.status), tone: statusTone(r, r.status) });
  } else if (r.type === 'workstream' || r.type === 'risk') {
    if (r.level) bits.push({ text: cap(r.level), tone: levelTone(r.level) });
    if (notSelf(r.owner)) bits.push({ text: r.owner! });
    if (r.status) bits.push({ text: cap(r.status), tone: statusTone(r, r.status) });
    if (r.progress !== undefined) bits.push({ text: `${r.progress}%` });
  } else if (r.type === 'file') {
    bits.push({ text: r.facts.find((f) => f.key === 'kind')?.value ?? 'File' });
    const where = r.facts.find((f) => f.key === 'where')?.value;
    if (where) bits.push({ text: where });
  } else if (r.type === 'person' || r.type === 'org') {
    // A person's line reads by their role in this context via item.whys.
  } else if (r.type === 'project') {
    const stored = r.facts.find((f) => f.key === 'health')?.value;
    const health = effectiveHealth({ health: stored, lateMine: r.lateMine ?? 0, due: r.due, status: r.status }) ?? stored;
    if (health) bits.push({ text: cap(health), tone: statusTone(r, health) });
  }
  const fmtIsoInText = (s: string) =>
    s.replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (iso) => {
      const ms = readDate(iso);
      return ms === null ? iso : shortDate(ms);
    });
  const why = item.whys
    .filter((w) => {
      if (!w) return false;
      if (r.type === 'person' && w === bits[0]?.text) return false;
      if (r.type === 'action' && w.trim().toLowerCase() === 'action') return false;
      if (here && w.trim().toLowerCase().replace(/^in /, '') === here) return false;
      if (r.type === 'action' && r.due && /^due /i.test(w)) return false;
      return true;
    })
    .map(fmtIsoInText)
    .join(', ');
  return { bits, why };
}

/** An action's words as people read them: its day and its @Name move into its metadata bits. */
export function actionWords(r: VaultRecord): { title: string; who?: string; day?: string } {
  if (r.type !== 'action') return { title: r.title };
  const said = extractAtMentions(stripDueMarks(r.title));
  const day = r.due ? undefined : /\b(\d{4}-\d{2}-\d{2})\b/.exec(r.title)?.[1];
  return {
    title: cleanTaskWords(said.title) || r.title,
    ...(r.owner || !said.mentions[0] ? {} : { who: said.mentions[0] }),
    ...(day && !said.title.includes(day) ? { day } : {}),
  };
}

export function ConnectedRow({ item, onOpen, below, page }: { item: ConnectedItem; onOpen(r: VaultRecord, page: boolean): void; below?: ReactNode; page?: string }) {
  const r = item.record;
  const { bits, why } = rowMeta(item, page);
  const said = actionWords(r);
  if (said.who && said.who.trim().toLowerCase() !== page?.trim().toLowerCase()) bits.unshift({ text: said.who, tone: 'none' });
  if (said.day && r.status !== 'done') bits.unshift({ text: shortDate(Date.parse(`${said.day}T12:00:00`)), tone: 'none' });
  return (
    <li>
      <button
        type="button"
        className={`peek-row kind-${r.type}${isOpenRecord(r) ? '' : ' is-done'}`}
        title={`${r.title}${'\n'}Open it (Ctrl+click: beside it)`}
        onClick={(e) => onOpen(r, e.ctrlKey || e.metaKey)}
      >
        <span className="peek-row-main">
          <span className="peek-row-title">{saidTitle(said.title)}</span>
          {bits.length > 0 && (
            <span className="peek-row-meta">
              {bits.map((b, i) => (
                <span key={i} className={b.tone && b.tone !== 'none' ? `peek-tone tone-${b.tone}` : undefined}>
                  {b.text}
                </span>
              ))}
            </span>
          )}
          {why && <span className="peek-row-why">{why}</span>}
        </span>
      </button>
      {below}
    </li>
  );
}

export function ConnectedGroupList({
  g,
  onOpen,
  below,
  shownAtFirst = SHOWN,
  page,
}: {
  g: ConnectedGroup;
  onOpen(r: VaultRecord, page: boolean): void;
  below?(r: VaultRecord): ReactNode;
  shownAtFirst?: number;
  /** What the page they are listed on is called. */
  page?: string;
}) {
  const [all, setAll] = useState(false);
  const open = g.items.filter((x) => isOpenRecord(x.record)).length;
  const shown = all ? g.items : g.items.slice(0, shownAtFirst);
  const counts = g.key === 'actions' && open !== g.items.length ? `${open} open of ${g.items.length}` : String(g.items.length);
  return (
    <section className="peek-group" data-group={g.key} aria-label={g.label}>
      <h3 className="peek-group-head">
        <span>{g.label}</span>
        <span className="peek-group-count">{counts}</span>
      </h3>
      <ul className="peek-list">
        {shown.map((it) => (
          <ConnectedRow key={it.record.id} item={it} onOpen={onOpen} below={below?.(it.record)} page={page} />
        ))}
      </ul>
      {g.items.length > shownAtFirst && (
        <button type="button" className="peek-more" onClick={() => setAll((a) => !a)}>
          {all ? 'Show fewer' : `Show all ${g.items.length}`}
        </button>
      )}
    </section>
  );
}
