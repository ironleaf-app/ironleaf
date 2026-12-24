// Another window has these notes open for writing: said once, across the top of the desk, with the two ways on.

import { Btn } from '../desk/kit/parts';

export function LockNotice({ words, otherApp, onOpenOther, onReadOnly }: { words: string; otherApp: 'neuralspark' | 'neuralvault' | null; onOpenOther(): void; onReadOnly(): void }) {
  return (
    <div className="tm-elsewhere" role="alert">
      <p>{words}</p>
      {otherApp && <Btn title="Open the other window, where your notes are open" onClick={onOpenOther}>Open it there</Btn>}
      <Btn kind="main" title="Stay here and read. What you write is saved once the other window closes." onClick={onReadOnly}>Just read here</Btn>
    </div>
  );
}
