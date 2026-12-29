// "Put it my way": a draft said again the way you write, with the facts held where they were. The first time, it asks
// which pages to learn from, there and then.

import { useEffect, useState, type ReactNode } from 'react';
import { inWords, upper } from '../../../../shared/noticed/say';
import { Btn } from '../../desk/kit/parts';
import { useAi } from '../../state/ai';
import { toast } from '../../state/store';
import { putMyWay, stopVoice, useWay } from './state';
import { WayFrom } from './Way';

const lines = (n: number): string => `${upper(inWords(n))} ${n === 1 ? 'line' : 'lines'}`;

export interface MyWay {
  /** Its press, for a row of them; null when there is no AI. */
  press: ReactNode;
  /** What it asks the first time, to stand over that row. */
  asks: ReactNode;
}
/** `change` puts the new words in and says so, with its own Undo. */
export function useMyWay({ text, of, can = true, kind, change }: { text: string; of?: string; can?: boolean; kind?: 'quiet'; change(next: string, said: string): void }): MyWay {
  const ai = useAi();
  const { way, busy } = useWay(of);
  const [asks, setAsks] = useState(false);
  const mine = busy === 'put';
  useEffect(() => () => stopVoice(), []);
  if (!ai) return { press: null, asks: null };
  const put = async () => {
    setAsks(false);
    const got = await putMyWay(text, of);
    if (!got) return;
    if (!got.put) return void toast('It reads the way you write already. Nothing was changed.');
    change(got.text, `${lines(got.put)} put your way. ${got.kept ? `${lines(got.kept)} would have changed a fact, so ${got.kept === 1 ? 'it was' : 'they were'} left.` : 'The facts are the same.'}`);
  };
  return {
    press: mine
      ? <Btn kind="quiet" onClick={stopVoice} title="Stop">Putting it your way… Stop</Btn>
      : <Btn kind={kind} aria-expanded={way?.words ? undefined : asks} disabled={!can || !text.trim() || !way || busy !== null} title="Says it the way you write. The facts stay" onClick={() => (way?.words.trim() ? void put() : setAsks((v) => !v))}>Put it my way</Btn>,
    asks: asks && <div className="x-way-asks"><h3>It hasn’t learnt how you write yet</h3><WayFrom but={of} then={() => void put()} /></div>,
  };
}
