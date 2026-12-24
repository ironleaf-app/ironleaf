// The project's pulse (3.1, 9 Dec 2026): the signals that say how a project stands, as big clickable numbers in its
// hero, the way Today's banner reads the day. Progress as a ring, the due day as a countdown, then your next steps,
// what waits on others, the open risks and the decisions kept. Each one is a way in: it opens its tab.

import type { HubAction } from '../../../../shared/project-hub';
import { readDate, shortDate } from '../../lib/projectLook';

export interface PulseCounts {
  next: number;
  late: number;
  waiting: number;
  risks: number;
  decisions: number;
}

/** Days from today to a project's due day (negative when gone by), or null when it has none. */
export function daysToDue(due?: string): number | null {
  const ms = readDate(due);
  if (ms === null) return null;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  return Math.round((ms - start.getTime()) / 86400000);
}

function dueTile(days: number | null, finished: boolean): { n: string; label: string; tone: string } {
  if (days === null) return { n: '–', label: 'No due day', tone: 'zero' };
  if (finished) return { n: '✓', label: 'Finished', tone: 'ok' };
  if (days < 0) return { n: String(-days), label: -days === 1 ? 'day late' : 'days late', tone: 'late' };
  if (days === 0) return { n: '0', label: 'Due today', tone: 'due' };
  return { n: String(days), label: days === 1 ? 'day to go' : 'days to go', tone: days <= 7 ? 'due' : 'calm' };
}

export function ProjectPulse({
  progress,
  due,
  finished,
  counts,
  onProgress,
  onSection,
}: {
  progress: number | undefined;
  due: string | undefined;
  finished: boolean;
  counts: PulseCounts;
  onProgress(anchor: HTMLElement): void;
  onSection(id: 'whats-next' | 'waiting' | 'risks' | 'decisions' | 'key-dates'): void;
}) {
  const d = dueTile(daysToDue(due), finished);
  const pct = typeof progress === 'number' ? Math.max(0, Math.min(100, Math.round(progress))) : undefined;
  // 3.2: the label never wraps to a second row of tiles — it reads whole on hover instead.
  const tile = (key: string, n: number, label: string, tone: string, id: Parameters<typeof onSection>[0], title: string) => (
    <button key={key} type="button" className={`pj-pulse-tile is-${n === 0 ? 'zero' : tone}`} onClick={() => onSection(id)} title={title}>
      <span className="pj-pulse-n">{n}</span>
      <span className="pj-pulse-label" title={label}>{label}</span>
    </button>
  );
  return (
    <div className="pj-pulse" role="group" aria-label="How it stands">
      <button type="button" className={`pj-pulse-tile pj-pulse-progress${pct === undefined ? ' is-zero' : ''}`} onClick={(e) => onProgress(e.currentTarget)} title="Change how far through it is">
        <span className="pj-pulse-ring" style={{ ['--p' as string]: pct ?? 0 }} aria-hidden="true">
          <span>{pct === undefined ? '' : `${pct}%`}</span>
        </span>
        <span className="pj-pulse-label" title={pct === undefined ? 'No progress set' : 'done'}>{pct === undefined ? 'No progress set' : 'done'}</span>
      </button>
      <button type="button" className={`pj-pulse-tile is-${d.tone}`} onClick={() => onSection('key-dates')} title="Open Key dates">
        <span className="pj-pulse-n">{d.n}</span>
        <span className="pj-pulse-label">{d.label}</span>
      </button>
      {tile('next', counts.next, counts.late > 0 ? `Your next · ${counts.late} late` : 'Your next', counts.late > 0 ? 'late' : 'due', 'whats-next', 'Open Your next')}
      {tile('waiting', counts.waiting, 'Waiting on others', 'wait', 'waiting', 'Open Waiting on others')}
      {tile('risks', counts.risks, counts.risks === 1 ? 'Open risk' : 'Open risks', 'risk', 'risks', 'Open Risks')}
      {tile('decisions', counts.decisions, counts.decisions === 1 ? 'Decision' : 'Decisions', 'meet', 'decisions', 'Open Decisions')}
    </div>
  );
}

/** The one next step, under the summary: what, with whom, by when. */
export function NextStepLine({ next, onOpen }: { next: HubAction | null; onOpen(): void }) {
  if (!next) return null;
  const formatWhen = (w?: string): string => {
    if (!w) return '';
    const trimmed = w.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const ms = readDate(trimmed);
      if (ms !== null) return shortDate(ms);
    }
    return trimmed;
  };
  const bits = [next.person || next.who, formatWhen(next.when)].filter((s) => s && s.trim());
  return (
    <button type="button" className={`pj-hero-next${next.overdue ? ' is-late' : ''}`} onClick={onOpen} title="Open this step">
      <span className="pj-hero-next-k">Next</span>
      <span className="pj-hero-next-what">{next.what}</span>
      {bits.length > 0 && <span className="pj-hero-next-meta">{bits.join(' · ')}</span>}
    </button>
  );
}
