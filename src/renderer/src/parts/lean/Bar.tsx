// What is held while a page is leant back: how far, how long what is left takes to read, and what can be done with it. It
// stands where the tools for writing were.

import { A_MINUTE as minuteOf, readingTime } from '../../../../shared/lean';
import { Btn, Tool } from '../../desk/kit/parts';
import { Scale } from './scale';

const HAVE = [1, 2, 5];

interface Props {
  level: number;
  minutes: number | null;
  left: number;
  words: number;
  onLevel(level: number): void;
  onMinutes(minutes: number): void;
  onCopy?(): void;
  onPut?(): void;
  onClose(): void;
}

export function Bar({ level, minutes, left, words, onLevel, onMinutes, onCopy, onPut, onClose }: Props) {
  const all = readingTime(words);
  const now = readingTime(left);
  const have = HAVE.filter((m) => m * minuteOf < words);
  return (
    <div className="x-lean-bar" role="toolbar" aria-label="Lean back">
      <Scale level={level} onLevel={onLevel} />
      <p className="x-lean-time" role="status"><b>{now}</b> of {/ min$/.test(now) ? all.replace(/ min$/, '') : all}</p>
      {!!have.length && (
        <div className="x-lean-have" role="group" aria-label="Fit it to the time there is">
          <span>I have</span>
          {have.map((m) => <button key={m} type="button" aria-pressed={minutes === m} aria-label={`I have ${m} ${m === 1 ? 'minute' : 'minutes'}`} title={`Keep the best that can be read in ${m} ${m === 1 ? 'minute' : 'minutes'}`} onClick={() => onMinutes(m)}>{m}</button>)}
          <span>min</span>
        </div>
      )}
      <span className="x-lean-acts">
        {onCopy && <Btn kind="quiet" title="Copy the lines still on the page" onClick={onCopy}>Copy what’s left</Btn>}
        {onPut && <Btn kind="quiet" title="Write these lines at the top of the note, under “In short”" onClick={onPut}>Put it at the top</Btn>}
      </span>
      <span className="x-lean-small">
        {onCopy && <Tool icon="copy" name="Copy what’s left" onClick={onCopy} />}
        {onPut && <Tool icon="pin" name="Put it at the top of the note" onClick={onPut} />}
      </span>
      <Tool icon="close" name="Back to every word (Esc)" onClick={onClose} />
    </div>
  );
}
