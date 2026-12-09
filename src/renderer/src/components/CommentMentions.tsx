// Comments that name a person (3.1 wave A, #3): on their page, each with the words it is about and the note it is in,
// newest first. Clicking one opens the note with its Comments panel on that thread.

import { useEffect, useState } from 'react';
import type { CommentMention } from '../../../shared/comments';
import { useApp } from '../state/store';

export function CommentMentions({ name }: { name: string }) {
  const revision = useApp((s) => s.revision);
  const [list, setList] = useState<CommentMention[]>([]);
  useEffect(() => {
    let live = true;
    void window.nv.comments.mentions(name).then((l) => live && setList(l), () => live && setList([]));
    return () => {
      live = false;
    };
  }, [name, revision]);
  if (!list.length) return null;
  const open = (m: CommentMention) => {
    void import('../state/actions').then((A) => A.openPath(m.note));
    void import('../state/comments').then((c) => setTimeout(() => c.openCommentsPanel(m.note, m.thread), 300));
  };
  return (
    <section className="pj-ov-block cmt-mentions" aria-label="Mentioned in comments">
      <h2>Mentioned in comments</h2>
      <ul>
        {list.slice(0, 8).map((m) => (
          <li key={`${m.note}:${m.thread}:${m.at}`}>
            <button type="button" className={`cmt-mention-row${m.resolved ? ' is-resolved' : ''}`} onClick={() => open(m)}>
              <span className="cmt-mention-text">{m.text.replace(/@\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, '@$1')}</span>
              <span className="cmt-mention-where">
                {m.author} on “{m.quote}” · {m.note.split('/').pop()!.replace(/\.md$/i, '')}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
