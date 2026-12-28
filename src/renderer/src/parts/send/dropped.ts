// A file that came back, dropped anywhere on Ironleaf. Only a web page is looked at, and one that isn't an answer goes
// on to wherever it was dropped, as if nobody had looked.

import { takeAnswer } from './open';

/** A drop already looked at and handed on. */
const passed = new WeakSet<Event>();

export function takeDropped(): () => void {
  const onDrop = (e: DragEvent): void => {
    const files = [...(e.dataTransfer?.files ?? [])];
    if (passed.has(e) || !files.length || !files.every((f) => /\.html?$/i.test(f.name))) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const { target, clientX, clientY } = e;
    void (async () => {
      const others: File[] = [];
      for (const f of files) {
        // What an answer is known by stands near its end, after the page itself.
        const ours = (await f.slice(-1_500_000).text()).includes('id="ironleaf-sent"');
        const at = ours && window.nv.files.pathOf(f);
        if (ours) await takeAnswer(at || undefined, at ? undefined : await f.text());
        else others.push(f);
      }
      if (!others.length || !target) return;
      const rest = new DataTransfer();
      for (const f of others) rest.items.add(f);
      const again = new DragEvent('drop', { bubbles: true, cancelable: true, composed: true, dataTransfer: rest, clientX, clientY });
      passed.add(again);
      target.dispatchEvent(again);
    })();
  };
  // Over a drawn table or a page of figures nothing else takes a file, and a drop there would be lost.
  const onOver = (e: DragEvent): void => {
    if (!e.dataTransfer || ![...e.dataTransfer.items].some((i) => i.kind === 'file' && i.type === 'text/html')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };
  window.addEventListener('dragover', onOver, true);
  window.addEventListener('drop', onDrop, true);
  return () => {
    window.removeEventListener('dragover', onOver, true);
    window.removeEventListener('drop', onDrop, true);
  };
}
