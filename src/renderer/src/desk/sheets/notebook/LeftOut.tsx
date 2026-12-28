// What was kept from the model when a notebook made a page (a briefing, a quiz, a map…), in small print at its foot.

import { useEffect, useState } from 'react';
import { NOTEBOOK_FOLDER } from '../../../../../shared/notebook';

export function LeftOut({ path }: { path: string }) {
  const [words, setWords] = useState('');
  useEffect(() => {
    setWords('');
    // Only a notebook's own folder holds such pages.
    if (!path.split('/').slice(0, -1).includes(NOTEBOOK_FOLDER)) return;
    let here = true;
    window.nv.notebook.leftOut(path).then((left) => here && setWords(left?.words ?? ''), () => {});
    return () => void (here = false);
  }, [path]);
  return words ? <p className="cv-left">{words}</p> : null;
}
