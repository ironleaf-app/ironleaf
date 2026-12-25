// A fact that is changed where it stands: press it, type, Enter keeps it and Escape puts it back.

import { useEffect, useRef, useState } from 'react';

export function Inplace({ value, name, empty, onSave }: { value: string; name: string; empty: string; onSave(v: string): Promise<boolean> }) {
  const [words, setWords] = useState<string | null>(null);
  // What was just kept shows at once, and gives way to what the note says: soon in any case, as it may be taken back
  // before the note was read again.
  const [kept, setKept] = useState<string | null>(null);
  useEffect(() => setKept(null), [value]);
  useEffect(() => {
    if (kept === null) return;
    const t = setTimeout(() => setKept(null), 2000);
    return () => clearTimeout(t);
  }, [kept]);
  const shown = kept ?? value;
  // Finished with a key, the keys go back to the fact (and the same Enter doesn’t press it again).
  const keyed = useRef(false);
  if (words === null)
    return <button type="button" autoFocus={keyed.current} className="pp-fact" data-empty={!shown || undefined} title={shown ? `Change the ${name}` : undefined} aria-label={shown ? `${shown}. Change the ${name}` : empty} onClick={() => ((keyed.current = false), setWords(shown))}>{shown || empty}</button>;
  const end = (keep: boolean) => {
    const next = words.trim();
    if (keep && next !== shown) {
      setKept(next);
      void onSave(next).then((ok) => ok || setKept(null));
    }
    setWords(null);
  };
  return (
    <input
      className="d-inplace pp-fact-box"
      style={{ width: `${Math.max(words.length, name.length + 4) + 2}ch` }}
      autoFocus
      aria-label={`The ${name}`}
      placeholder={name.replace(/^./, (c) => c.toLocaleUpperCase('en-AU'))}
      value={words}
      onChange={(e) => setWords(e.target.value)}
      onBlur={() => end(true)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key !== 'Enter' && e.key !== 'Escape') return;
        e.preventDefault();
        keyed.current = true;
        end(e.key === 'Enter');
      }}
    />
  );
}
