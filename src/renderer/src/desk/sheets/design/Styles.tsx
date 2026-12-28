// The styles, each on a small sheet of its own paper in its own letters.

import { useEffect, useMemo, useState } from 'react';
import { styleChip, STYLES } from '../../../../../shared/press';
import { loadFaces } from '../../../lib/press-faces';

export function Styles({ value, accent, onChange, names }: { value: string; accent: string | null; onChange(id: string): void; names?: boolean }) {
  // Drawn at once, and again when every style's letters are here.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    void Promise.all(STYLES.map(loadFaces)).then(() => live && setReady(true));
    return () => void (live = false);
  }, []);
  const chips = useMemo(() => STYLES.map((s) => ({ ...s, svg: styleChip(s, accent) })), [accent, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="dn-styles" role="radiogroup" aria-label="Style" data-names={names || undefined}>
      {chips.map((s) => (
        <button key={s.id} type="button" role="radio" aria-checked={s.id === value} title={`${s.name}: ${s.line}`} onClick={() => onChange(s.id)}>
          <span className="dn-chip" dangerouslySetInnerHTML={{ __html: s.svg }} />
          <span>{s.name}</span>
        </button>
      ))}
    </div>
  );
}
