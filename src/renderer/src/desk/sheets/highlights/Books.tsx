// Highlights from an e-reader: which books a file holds, before any of it comes in.

import type { BookPreview } from '../../../../../main/reading';
import { plural } from '../../../../../shared/words';
import * as A from '../../../state/actions';
import { toast } from '../../../state/store';
import { Ask } from '../places/Ask';

export function Books({ of, onClose, onDone }: { of: BookPreview; onClose(): void; onDone(): void }) {
  const fresh = of.books.reduce((n, b) => n + b.fresh, 0);
  const bring = async () => {
    const r = await window.nv.reading.booksImport(of.token);
    toast(r.words, r.paths[0] ? { label: 'Open', run: () => A.openPath(r.paths[0]) } : undefined);
    onDone();
  };
  return (
    <Ask
      title={fresh ? `${plural(fresh, 'new highlight')} in ${plural(of.books.length, 'book')}` : 'You have all of these already'}
      say={fresh ? 'Each book becomes a note in Reading / Books. A book you have already keeps what you wrote in it.' : `Every highlight in “${of.file}” is in your notes.`}
      ok={fresh ? 'Bring them in' : undefined}
      onGo={bring}
      onClose={onClose}
    >
      <ul className="pl-names">
        {of.books.map((b) => (
          <li key={`${b.title}|${b.author}`}>{b.title}<small>{[b.author, b.fresh ? `${b.fresh} new` : 'nothing new'].filter(Boolean).join(', ')}</small></li>
        ))}
      </ul>
    </Ask>
  );
}
