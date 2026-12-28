// A locked link in a note ("iPad passcode: [locked](secret:…)"): pressed, a slip has what it holds, hidden until asked
// for. The note never holds it. The editor's links come through A.openLink; a page being read has its links caught here.

import { useEffect, useState } from 'react';
import type { SecretView } from '../../../shared/secrets';
import { Btn } from '../desk/kit/parts';
import { choose } from './Dialogs';
import { errorMessage } from '../lib/errors';
import { withStepUp } from '../lib/step-up';

const ID = /^[A-Za-z0-9_-]{6,40}$/;

/** One secret, its value hidden until asked for, and then only for a moment. */
function Kept({ of }: { of: SecretView }) {
  const [value, setValue] = useState<string | null>(null);
  const [said, setSaid] = useState('');
  useEffect(() => {
    if (value === null) return;
    const t = window.setTimeout(() => setValue(null), 20_000);
    return () => window.clearTimeout(t);
  }, [value]);
  const ask = <T,>(job: () => Promise<T>, then: (got: T) => void) => void withStepUp(job).then((got) => (setSaid(''), then(got)), (err) => setSaid(errorMessage(err)));
  return (
    <>
      {[of.username, of.where].filter(Boolean).map((w) => <p key={w}>{w}</p>)}
      <p className="sl-secret">
        <code>{value ?? of.masked}</code>
        <Btn kind="quiet" title={value === null ? 'For 20 seconds' : undefined} onClick={() => (value === null ? ask(() => window.nv.secrets.reveal(of.id), setValue) : setValue(null))}>{value === null ? 'Show it' : 'Hide it'}</Btn>
        <Btn onClick={() => ask(() => window.nv.secrets.copy(of.id), ({ seconds }) => setSaid(`Copied. It leaves the clipboard in ${seconds} seconds.`))}>Copy</Btn>
      </p>
      {said && <p role="status">{said}</p>}
    </>
  );
}

/** What a locked link holds, or the way to unlock it. */
export async function showSecret(rawId: string): Promise<void> {
  const id = rawId.trim();
  if (!ID.test(id)) return void choose('This locked link is broken', [], 'It doesn’t name anything Ironleaf can open. Mend it in the note, or make the link again.');
  const { openSecrets } = await import('../state/actions');
  const status = await window.nv.secrets.status().catch(() => null);
  if (!status?.unlocked) {
    const go = await choose('This is locked', [{ id: 'unlock', label: status?.exists ? 'Unlock it' : 'Set it up', primary: true }], 'It is kept in Locked, never in the note. Unlock it to see it or copy it.');
    if (go) openSecrets('secrets');
    return;
  }
  const secret = (await window.nv.secrets.list().catch(() => [])).find((s) => s.id === id);
  const go = await choose(secret?.name ?? 'It isn’t in Locked any more', [{ id: 'open', label: 'Open Locked' }], secret ? <Kept of={secret} /> : 'It was deleted, or hasn’t reached this PC yet.');
  if (go) openSecrets('secrets');
}

let caught = false;
/** Plain links to locked things open the slip, from anywhere in the window. */
export function catchSecretLinks(): void {
  if (caught) return;
  caught = true;
  document.addEventListener(
    'click',
    (e) => {
      const a = (e.target as HTMLElement | null)?.closest?.('a[href^="secret:"]') as HTMLAnchorElement | null;
      if (!a) return;
      e.preventDefault();
      e.stopPropagation();
      void showSecret(a.getAttribute('href')!.slice(7));
    },
    true,
  );
}
