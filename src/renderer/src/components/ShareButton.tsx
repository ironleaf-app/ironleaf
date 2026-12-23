// The unified Share button on a page's top bar: one obvious Share menu holding "Share encrypted link…",
// clean-copy ways (Save as PDF, Copy as formatted text, Save as Markdown, Email it), and Publish as a website.
// Private notes have no Share: they stay in the encrypted store.

import { isShareablePath } from '../../../shared/share';
import { openMenu, type MenuItem } from './Menu';
import { shareMenuItems } from '../state/share';

/** Builds the unified Share menu items with encrypted link sharing at the top when available. */
export function unifiedShareMenuItems(
  path: string,
  opts?: { publish?: MenuItem; onShareLink?: () => void },
): MenuItem[] {
  const base = shareMenuItems(path, opts?.publish ? { publish: opts.publish } : undefined);
  if (!opts?.onShareLink) return base;
  return [
    { label: 'Share encrypted link…', icon: 'link', run: opts.onShareLink },
    { separator: true },
    ...base,
  ];
}

export function ShareButton({
  path,
  className,
  overflow,
  overflowOrder,
  publish,
  onShareLink,
}: {
  path: string;
  className?: string;
  overflow?: string;
  overflowOrder?: number;
  publish?: MenuItem;
  onShareLink?: () => void;
}) {
  if (!isShareablePath(path)) return null;
  return (
    <button
      type="button"
      className={className ?? 'btn'}
      data-overflow={overflow}
      data-overflow-order={overflowOrder}
      title="Share this page: encrypted link, PDF, formatted text, Markdown, email or website"
      onClick={(e) => openMenu(e.currentTarget, unifiedShareMenuItems(path, { publish, onShareLink }))}
    >
      Share
    </button>
  );
}
