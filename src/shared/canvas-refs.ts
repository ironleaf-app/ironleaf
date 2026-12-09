// Which canvases a note sits on (3.1 links3, 10 Dec 2026, #25): a canvas's file cards (and live task cards) name notes
// by their vault path. Read here from a board's text, never failing on a damaged one; the window keeps the answer per
// canvas until the canvas's file changes (src/renderer/src/lib/canvasRefs.ts), so a note's context asks cheaply.

export interface CanvasRef {
  /** The card's id on the board. */
  card: string;
  /** The vault path the card shows. */
  path: string;
}

/** The notes and files a board's cards show: file cards by their file, task cards by the note the task is in. */
export function canvasFileRefs(text: string): CanvasRef[] {
  let doc: unknown;
  try {
    doc = JSON.parse(String(text ?? '') || '{}');
  } catch {
    return [];
  }
  const nodes = doc && typeof doc === 'object' && Array.isArray((doc as { nodes?: unknown }).nodes) ? ((doc as { nodes: unknown[] }).nodes) : [];
  const out: CanvasRef[] = [];
  for (const raw of nodes) {
    if (!raw || typeof raw !== 'object') continue;
    const n = raw as Record<string, unknown>;
    if (typeof n.id !== 'string' || !n.id) continue;
    const bound = n.neuralvault && typeof n.neuralvault === 'object' ? (n.neuralvault as Record<string, unknown>) : null;
    const file = n.type === 'file' && typeof n.file === 'string' ? n.file : bound?.part === 'task' && typeof bound.path === 'string' ? bound.path : '';
    if (file) out.push({ card: n.id, path: file.replace(/\\/g, '/').replace(/^\/+/, '') });
  }
  return out;
}

/** The cards on a board that show one note (its first card first). */
export function cardsFor(refs: readonly CanvasRef[], notePath: string): string[] {
  const want = notePath.toLowerCase();
  return refs.filter((r) => r.path.toLowerCase() === want).map((r) => r.card);
}

/** The note a link dropped on a board names: a wiki link as written; a Markdown link's address decoded, or as written
 *  when it doesn't decode ("[Plan](50%_off.md)"; 3.1, 10 Dec 2026: the drop failed with nothing said). */
export function droppedTarget(text: string, target: string): string {
  if (/^!?\[\[/.test(text)) return target;
  try {
    return decodeURIComponent(target);
  } catch {
    return target;
  }
}
