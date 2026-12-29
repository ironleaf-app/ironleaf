// Links a note could have: the names of other notes written in it and not linked yet, and, when it is asked, what the
// assistant would add, in pencil. What is ticked becomes links in one go, which one Undo takes back.

import { undo } from '@codemirror/commands';
import { useEffect, useState } from 'react';
import type { AiLinkResult, Mention } from '../../../../../shared/types';
import { plural } from '../../../../../shared/words';
import { errorMessage } from '../../../lib/errors';
import { editorsOf } from '../../../state/layout';
import { toast, useApp } from '../../../state/store';
import { Btn, Part, Row, Rows, Tick, Wait } from '../../kit/parts';
import { Ask } from '../places/Ask';
import { saidTitle } from '../../work/notes';

interface Could {
  id: string;
  /** The words in the note that become the link; none when it belongs in a line at the foot. */
  phrase: string;
  title: string;
  target: string;
  line?: number;
  why?: string;
}

export function Links({ path, onClose }: { path: string; onClose(): void }) {
  const canAsk = useApp((s) => s.settings?.ai.ready !== false);
  const [named, setNamed] = useState<Mention[] | null>(null);
  const [more, setMore] = useState<AiLinkResult | null>(null);
  const [asking, setAsking] = useState(false);
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(new Set());
  const text = () => editorsOf(path)[0]?.getText() ?? '';
  // "Untitled" is no name yet: every note that happens to say the word is not about this one.
  useEffect(() => void (/(?:^|\/)untitled(?: \d+)?\.md$/i.test(path) ? setNamed([]) : window.nv.index.mentions(path, text()).then(setNamed, () => setNamed([]))), [path]);

  const here: Could[] = (named ?? []).map((m) => ({ id: `${m.target}\n${m.phrase}`, phrase: m.phrase, title: m.targetTitle, target: m.target, line: m.line }));
  const known = new Set(here.map((c) => c.target));
  const added: Could[] = (more?.suggestions ?? []).filter((s) => !known.has(s.target)).map((s) => ({ id: `${s.target}\n${s.phrase}`, phrase: s.phrase, title: s.targetTitle, target: s.target, why: s.reason }));
  // Names already written are ticked to begin with; what the assistant adds waits for a yes.
  const on = (c: Could) => (c.why === undefined) !== flipped.has(c.id);
  const chosen = [...here, ...added].filter(on);
  const flip = (id: string) => setFlipped((was) => {
    const next = new Set(was);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const ask = async () => {
    setAsking(true);
    setMore(await window.nv.ai.suggestLinks(path, text()).catch((err): AiLinkResult => ({ suggestions: [], truncated: false, error: errorMessage(err) })));
    setAsking(false);
  };
  const link = () => {
    const editor = editorsOf(path)[0];
    const made = editor?.makeLinks(chosen) ?? 0;
    if (!made) throw new Error('The note has changed since, so nothing was linked. Close this and look again.');
    onClose();
    toast(`${plural(made, 'link')} added.`, { label: 'Undo', run: () => void (editor!.view() && undo(editor!.view()!)) });
  };
  const row = (c: Could) => <Row key={c.id} tick={<Tick on={on(c)} name={`Link ${c.phrase || c.title}`} onChange={() => flip(c.id)} />} name={c.phrase || saidTitle(c.title)} say={c.why || (c.phrase.toLowerCase() === c.title.toLowerCase() ? undefined : `To ${saidTitle(c.title)}`)} data={{ 'data-pencil': c.why === undefined ? undefined : '' }} />;
  return (
    <Ask
      title="Links for this note"
      say={!named ? 'Looking for names of your other notes in it.' : here.length ? 'These are names of your other notes, written here and not linked yet.' : 'Every note named here is linked already.'}
      ok={chosen.length || !named || here.length || added.length ? (chosen.length ? `Add ${plural(chosen.length, 'link')}` : 'Add links') : undefined}
      onGo={chosen.length ? link : undefined}
      more={canAsk && !more && !asking && <Btn kind="quiet" onClick={() => void ask()}>Ask the assistant for more</Btn>}
      onClose={onClose}
    >
      {(here.length > 0 || asking || more) && (
        <div className="sl-list d-scroll">
          {here.length > 0 && <Rows name="Names to link">{here.map(row)}</Rows>}
          {asking && <Part name="From the assistant"><Wait lines={3} name="Reading the note, and the titles of the notes like it" /></Part>}
          {more && (
            <Part name="From the assistant">
              {added.length > 0 ? <Rows name="From the assistant">{added.map(row)}</Rows> : <p className="d-said">{more.error ?? 'Nothing else in your notes is close enough to be worth a link.'}</p>}
              {(more.truncated || more.left) && <p className="d-said" data-foot>{[more.truncated && 'The note is long, so only its first part was read.', more.left?.words].filter(Boolean).join(' ')}</p>}
            </Part>
          )}
        </div>
      )}
    </Ask>
  );
}
