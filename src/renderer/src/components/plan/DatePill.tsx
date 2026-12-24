// A day in plain words, red once it has passed.
import { longDay } from '../../../../shared/timeline';
import { datePill, dateTone, dateWords, type DateTone } from './plan';

export function DatePill({ offset, now, day, today, words, tone }: { offset?: number | null; now?: Date; day?: number; today?: number; words?: string; tone?: DateTone | 'ok' | 'warn' | 'bad' }) {
  if (day !== undefined || today !== undefined) {
    const t = tone ?? dateTone(day, today ?? 0);
    const label = words ?? dateWords(day, today ?? 0);
    return (
      <span className="d-when" data-tone={t === 'late' || t === 'bad' ? 'late' : undefined} title={day !== undefined ? longDay(day) : label}>
        {label}
      </span>
    );
  }
  const p = datePill(offset ?? null, now ?? new Date());
  const t = tone ?? p.tone;
  return <span className="d-when" data-tone={t === 'bad' || t === 'late' ? 'late' : undefined}>{words ?? p.words}</span>;
}
