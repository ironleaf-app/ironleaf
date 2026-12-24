// A state in plain words, with one coloured mark: red ink when it needs somebody, the leaf when it is well.
import { statusOf, statusPill, type StatusTone } from './plan';

export function StatusPill({ words, label, tone, size = 'regular' }: { words?: string; label?: string; tone?: StatusTone; size?: 'small' | 'regular' }) {
  const small = size === 'small' ? statusPill(words) : null;
  const s = label ? { label, tone: tone ?? ('none' as StatusTone) } : size === 'small' ? (small ? { label: small.words, tone: small.tone as StatusTone } : null) : statusOf(words);
  if (!s) return null;
  return <span className="d-state" data-tone={s.tone}>{s.label}</span>;
}
