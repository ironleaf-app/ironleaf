// Whose it is, by name. Your own name is never said on your own things: callers that know who you are pass `me`.
import { isOwnName, ownerName } from './plan';

export function OwnerChip({ name, onClick, title, size = 'regular', me }: { name: string; onClick?(): void; title?: string; size?: 'small' | 'regular'; me?: string | null }) {
  const shown = ownerName(name);
  if (!shown) return null;
  if (me !== undefined && isOwnName(shown, me)) return null;
  return onClick ? (
    <button type="button" className="d-who" title={title ?? (size === 'small' ? shown : `Everything about ${shown}`)} onClick={(e) => { e.stopPropagation(); onClick(); }} onKeyDown={(e) => e.stopPropagation()}>{shown}</button>
  ) : (
    <span className="d-who" title={title ?? shown}>{shown}</span>
  );
}
