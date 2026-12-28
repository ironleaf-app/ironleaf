// "Describe the block you want": the AI writes it, it runs here in its sealed frame, and it is kept only when somebody
// says so.

import { useEffect, useRef, useState } from 'react';
import type { BlockNote } from '../../../../../shared/block-note';
import { startsNow } from '../../../../../shared/blocks-ready/names';
import { Btn } from '../../../desk/kit/parts';
import { isEnterKey } from '../../../lib/enterKey';
import { errorMessage } from '../../../lib/errors';
import { aiHere } from '../../../state/ai';
import { usePrefs } from '../../../state/store';
import { askWords, blockIn, nameFrom } from './ask';
import { LiveBlock } from './LiveBlock';

type Said = { now: 'asking'; so: number } | { now: 'made'; note: BlockNote; want: string; n: number } | { now: 'words'; words: string };

export function Describe({ from, onKeep }: { from?: { name: string; note: BlockNote }; onKeep(name: string, note: BlockNote): void }) {
  usePrefs();
  const [want, setWant] = useState('');
  const [said, setSaid] = useState<Said | null>(null);
  const [wrong, setWrong] = useState('');
  const asking = useRef('');
  const stop = () => {
    if (asking.current) void window.nv.ai.cancel(asking.current).catch(() => undefined);
    asking.current = '';
  };
  useEffect(() => stop, []);
  useEffect(() => window.nv.on.chatDelta(({ requestId, text }) => requestId === asking.current && setSaid((s) => (s?.now === 'asking' ? { now: 'asking', so: s.so + text.split('\n').length - 1 } : s))), []);
  // On a block's own page this stands at the foot: the answer is brought into sight.
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (said && said.now !== 'asking') box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [said]);
  if (!aiHere()) return null;

  const ask = async () => {
    if (!want.trim()) return;
    stop();
    const id = crypto.randomUUID();
    asking.current = id;
    setSaid({ now: 'asking', so: 0 });
    setWrong('');
    const about = said?.now === 'made' ? { name: nameFrom(said.want), note: said.note } : from;
    const r = await window.nv.ai.chat(id, [{ role: 'user', content: askWords(want.trim(), about) }], { scope: 'all', answerOnly: true }).catch((e: unknown) => ({ text: '', error: errorMessage(e) }));
    if (asking.current !== id) return;
    asking.current = '';
    const note = blockIn(r.text);
    setSaid(note ? { now: 'made', note, want: said?.now === 'made' ? said.want : want.trim(), n: Date.now() } : { now: 'words', words: r.error || r.text || 'It didn’t answer.' });
    if (note) setWant('');
  };
  const made = said?.now === 'made' ? said : null;
  return (
    <section ref={box} className="x-make-ask" aria-label="Describe the block you want">
      {made && (
        <div className="x-make-draft">
          <LiveBlock key={made.n} name="The new block" code={made.note} source={startsNow(made.note.starts, new Date())} ready={false} onWrong={(words, line) => setWrong(line ? `Line ${line} of its script: ${words}` : words)} />
          {wrong && <p className="x-make-wrong" role="status">{wrong}</p>}
          <div className="x-make-acts">
            <Btn kind="main" onClick={() => (onKeep(from?.name ?? nameFrom(made.want), made.note), setSaid(null))}>Keep it</Btn>
            <Btn kind="quiet" onClick={() => (setSaid(null), setWrong(''))}>{from ? 'Leave it as it was' : 'Throw it away'}</Btn>
            <span className="d-facts">Written by the AI, and running sealed. Nothing is kept yet.</span>
          </div>
        </div>
      )}
      <form onSubmit={(e) => (e.preventDefault(), void ask())}>
        <textarea className="d-box" rows={1} value={want} aria-label={made || from ? 'What to change' : 'Describe the block you want'} placeholder={made || from ? 'Ask for a change to it' : 'Describe the block you want: a tally of birds seen, with a chart by week'} onChange={(e) => setWant(e.target.value)} onKeyDown={(e) => isEnterKey(e) && !e.shiftKey && (e.preventDefault(), void ask())} />
        {said?.now === 'asking' ? <Btn onClick={() => (stop(), setSaid(null))}>Stop</Btn> : <Btn type="submit" disabled={!want.trim()}>{made || from ? 'Change it' : 'Make it'}</Btn>}
      </form>
      {said?.now === 'asking' && <p className="d-facts" role="status">{said.so > 1 ? `Writing it, ${said.so} lines so far` : 'Thinking about it'}</p>}
      {said?.now === 'words' && <p className="x-make-wrong" role="status">{said.words}</p>}
    </section>
  );
}
