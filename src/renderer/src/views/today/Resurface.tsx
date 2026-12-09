// Resurface on Today (3.1, 9 Dec 2026; src/shared/resurface.ts): one to three things the person once highlighted, in a
// note (==marked words==) or a PDF, from notes not touched this week. The same all day; nothing shows when there are none.

import { useEffect, useState } from 'react';
import { agoWords, type Highlight } from '../../../../shared/resurface';
import { Icon } from '../../components/Icon';
import * as A from '../../state/actions';

export function Resurface() {
  const [items, setItems] = useState<(Highlight & { ago: number })[]>([]);
  // Read once a day's worth: a change to a note doesn't reshuffle what was brought back.
  useEffect(() => {
    // An answer that isn't a list (an older main process, a stand-in) shows nothing rather than breaking the page.
    const t = setTimeout(() => void window.nv.notebook.resurface().then((r) => setItems(Array.isArray(r) ? r : []), () => undefined), 600);
    return () => clearTimeout(t);
  }, []);
  if (!items.length) return null;
  const open = (h: Highlight, e: React.MouseEvent) => {
    const where = e.ctrlKey || e.metaKey ? 'tab' : 'current';
    if (h.pdf && h.page) void A.openLink(`${h.pdf}#page=${h.page}${h.id ? `&hl=${h.id}` : ''}`, undefined, where);
    else A.openPath(h.path, { where });
  };
  const now = Date.now();
  return (
    <section className="td-section rs-card" data-section="resurface" aria-labelledby="td-h-resurface">
      <header className="td-section-head">
        <h2 id="td-h-resurface">Resurface</h2>
        <span className="td-section-hint">From your highlights</span>
      </header>
      <ul className="rs-list">
        {items.map((h) => (
          <li key={`${h.path}:${h.text}`}>
            <button className="rs-item" onClick={(e) => open(h, e)} title={`Open ${h.title}`}>
              <blockquote className="rs-quote">{h.text}</blockquote>
              <span className="rs-from">
                <Icon name={h.pdf ? 'pdf' : 'highlight'} size={12} />
                <span className="rs-title">{h.title}</span>
                <span className="rs-ago">{agoWords(now - h.ago, now)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
