// A drawing as a picture, on a canvas card or in a dashboard: drawn in the look's own inks.

import { useEffect, useState } from 'react';
import { drawingToSvg, parseDrawing } from '../../../../../shared/drawing';
import { useApp } from '../../../state/store';

export function DrawingPreview({ path }: { path: string }) {
  const changed = useApp((s) => `${s.revision}:${s.files.find((f) => f.rel === path)?.mtime}`);
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    window.nv.files.readText(path).then((words) => {
      const { elements } = parseDrawing(words);
      return elements.length ? drawingToSvg(elements, { look: 'css', margin: 12 }) : 'Nothing drawn yet.';
    }).catch(() => 'This drawing can’t be read.').then((got) => alive && setSvg(got));
    return () => void (alive = false);
  }, [path, changed]);
  if (svg === null) return null;
  return svg.startsWith('<') ? <div className="cv-drawn" dangerouslySetInnerHTML={{ __html: svg }} /> : <p className="cv-quiet">{svg}</p>;
}
