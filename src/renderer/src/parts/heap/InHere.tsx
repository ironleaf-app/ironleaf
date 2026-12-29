// Something pasted on the Inbox itself, with no box to paste into: what it holds, and what can be done with it. Left alone,
// it goes away and nothing was kept.

import { useEffect } from 'react';
import { holds } from '../../../../shared/heap/apart';
import { keptText } from '../../../../shared/heap/mail';
import { plural } from '../../../../shared/words';
import { Btn, Tool } from '../../desk/kit/parts';
import { showError } from '../../state/store';
import { holdPasted, setPasted, takeItApart, usePasted } from './open';
import { putAway } from './put';
import { readHeap } from './read';

const AT = 'inbox';
export function PastedHere({ showing, canEdit }: { showing: boolean; canEdit: boolean }) {
  const pasted = usePasted(AT);
  useEffect(() => {
    if (!showing || !canEdit) return;
    const on = (e: ClipboardEvent) => {
      const to = e.target instanceof Element ? e.target : null;
      const text = e.clipboardData?.getData('text/plain') ?? '';
      if (e.defaultPrevented || e.clipboardData?.files.length || to?.closest('input, textarea, [contenteditable="true"], dialog') || text.trim().split(/\s+/).length < 6) return;
      e.preventDefault();
      setPasted({ at: AT, text, says: holds(readHeap(text)) });
    };
    document.addEventListener('paste', on);
    return () => document.removeEventListener('paste', on);
  }, [showing, canEdit]);
  if (!pasted) return null;
  const keep = async () => {
    const of = readHeap(pasted.text);
    const { subject, from } = of;
    const first = pasted.text.trim().split('\n')[0].replace(/[#*_>[\]|]/g, '').trim();
    setPasted(null);
    await putAway([], { title: subject || (from ? `From ${from}` : first.split(/\s+/).slice(0, 8).join(' ')) || 'Pasted words', text: keptText(pasted.text, of) });
  };
  return (
    <div className="n-bar x-said gf-here" role="status" onPointerEnter={holdPasted} onFocus={holdPasted}>
      <p>{pasted.says || `You pasted ${plural(pasted.text.trim().split(/\s+/).length, 'word')}.`}</p>
      <Btn kind={pasted.says ? 'quiet' : undefined} onClick={() => void keep().catch(showError)}>Keep it as a note</Btn>
      {pasted.says && <Btn onClick={() => (takeItApart({ text: pasted.text }), setPasted(null))}>Take it apart</Btn>}
      <Tool icon="close" name="Don’t keep it" onClick={() => setPasted(null)} />
    </div>
  );
}
