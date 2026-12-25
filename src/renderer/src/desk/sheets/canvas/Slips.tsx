// The slips a canvas opens: everything on it as a list, templates, saving it as a picture or PDF, and its keys.

import { useMemo, useState } from 'react';
import { showError, toast } from '../../../state/store';
import { cardTitle, cardWords } from '../../../views/canvas/cardText';
import { boardToSvg, exportPdfHtml, svgToPngBytes, type ExportBackground, type ExportPalette, type ExportScope } from '../../../views/canvas/whiteboard/export';
import { framesInOrder, nodesInsideFrame } from '../../../views/canvas/whiteboard/model';
import { isInk } from '../../../views/canvas/ink';
import { Btn, Field, Find, Key, Pick, PickOne, Row, Rows, Slip } from '../../kit/parts';
import { useCanvas, type Canvas } from './board';
import { kindOf, type Kind } from './faces';
import { inkOf, type CNode } from './look';
import { cardMenu } from './menus';
import { Templates } from './Templates';

// ── Everything on it ──

const CALLED: Record<Kind, string> = { text: 'Card', sticky: 'Sticky', words: 'Words', shape: 'Shape', table: 'Table', note: 'Note', picture: 'Picture', pdf: 'PDF', video: 'Video', audio: 'Sound', drawing: 'Drawing', link: 'Web link', file: 'File', board: 'Figures', fact: 'From the project', project: 'Project', task: 'Task' };

function Everything({ c, onClose }: { c: Canvas; onClose(): void }) {
  const [words, setWords] = useState('');
  const board = useCanvas(c, (s) => s.board)!;
  const want = words.trim().toLowerCase();
  const { groups, loose, ink } = useMemo(() => {
    const cards = board.nodes.filter((n) => !isInk(n) && n.type !== 'group');
    const within = board.nodes.filter((n) => n.type === 'group').map((g) => ({ g, in: nodesInsideFrame(cards, g).filter((n) => n.type !== 'group') }));
    const held = new Set(within.flatMap((x) => x.in.map((n) => n.id)));
    return { groups: within, loose: cards.filter((n) => !held.has(n.id)), ink: board.nodes.length - cards.length - within.length };
  }, [board]);
  const fits = (n: CNode) => !want || cardWords(n).includes(want);
  const go = (n: CNode) => {
    onClose();
    c.lookAt(n.id);
    requestAnimationFrame(c.focus);
  };
  const row = (n: CNode) => <Row key={n.id} name={cardTitle(n) || 'Nothing written yet'} facts={<span>{CALLED[kindOf(n)]}</span>} aside={n.nvLocked ? 'Locked' : undefined} onOpen={() => go(n)} menu={() => { c.choose([n.id]); return cardMenu(c, n); }} />;
  const shown = groups.map(({ g, in: inside }) => ({ g, in: fits(g) ? inside : inside.filter(fits) })).filter((x) => x.in.length || fits(x.g));
  const rest = loose.filter(fits);
  return (
    <div className="d-slip-in cv-all">
      <h2>Everything on it</h2>
      <Find value={words} onChange={setWords} placeholder="Find on this canvas" autoFocus />
      <div className="d-scroll">
        {shown.map((x) => <section key={x.g.id}><button type="button" className="d-link" onClick={() => go(x.g)}>{x.g.label || 'Group'}</button><Rows name={x.g.label || 'Group'}>{x.in.map(row)}</Rows></section>)}
        {rest.length > 0 && <section>{shown.length > 0 && <p className="cv-quiet">On their own</p>}<Rows name="On their own">{rest.map(row)}</Rows></section>}
        {!shown.length && !rest.length && <p className="cv-quiet">Nothing here has those words.</p>}
        {ink > 0 && !want && <p className="cv-quiet">And {ink === 1 ? 'one stroke' : `${ink} strokes`} of ink.</p>}
      </div>
      <div className="d-slip-acts"><Btn onClick={onClose}>Close</Btn></div>
    </div>
  );
}

// ── Saved as a picture or PDF ──

/** The paper's own colours as plain ones, for a file that leaves the app. */
function palette(): ExportPalette {
  const probe = document.createElement('i');
  document.querySelector('.cv')!.append(probe);
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const plain = (value: string) => {
    probe.style.color = value;
    ctx.fillStyle = getComputedStyle(probe).color;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return `rgb(${r}, ${g}, ${b})`;
  };
  const got: ExportPalette = {
    bg: plain('var(--sheet-2)'), surface: plain('var(--sheet)'), border: plain('var(--rule)'), text: plain('var(--ink)'), textMuted: plain('var(--ink-3)'), edge: plain('var(--ink-3)'), ink: plain('var(--draw-ink)'), accent: plain('var(--leaf)'),
    fontUi: getComputedStyle(probe).getPropertyValue('--prose'), presets: Object.fromEntries(['1', '2', '3', '4', '5', '6'].map((k) => [k, plain(inkOf(k)!)])),
  };
  probe.remove();
  return got;
}

function SaveAs({ c, first, onClose }: { c: Canvas; first: { scope: ExportScope; frameId?: string }; onClose(): void }) {
  const board = c.board!;
  const frames = framesInOrder(board);
  const [as, setAs] = useState<'png' | 'svg' | 'pdf'>('png');
  const [scope, setScope] = useState(first.scope);
  const [frame, setFrame] = useState(first.frameId ?? frames[0]?.id);
  const [paper, setPaper] = useState<ExportBackground>('theme');
  const [busy, setBusy] = useState(false);
  const label = frames.find((f) => f.id === frame)?.label || 'Frame';
  const save = async () => {
    setBusy(true);
    try {
      const colours = palette();
      const draw = (of: { scope: ExportScope; frameId?: string }, background: ExportBackground) => boardToSvg(board, { ...of, selectedIds: c.state.chosen, background, palette: colours });
      const name = scope === 'frame' ? `${c.name} – ${label}` : scope === 'selection' ? `${c.name} – Selection` : c.name;
      let file: string | null;
      if (as === 'pdf') {
        const pages = scope === 'all' && frames.length > 1 ? frames.map((f, i) => ({ label: f.label || `Frame ${i + 1}`, ...draw({ scope: 'frame', frameId: f.id }, 'white') })) : [{ label: name, ...draw({ scope, frameId: frame }, 'white') }];
        file = await window.nv.exports.brandPdf(name, exportPdfHtml(name, pages));
      } else {
        const { svg, width, height } = draw({ scope, frameId: frame }, paper);
        file = as === 'svg' ? await window.nv.exports.drawing(name, 'svg', svg) : await window.nv.exports.drawing(name, 'png', await svgToPngBytes(svg, width, height, 2));
      }
      if (file) toast(`Saved “${name}”.`, { label: 'Show it', run: () => void window.nv.exports.reveal(file!) });
      onClose();
    } catch (e) {
      showError(e);
      setBusy(false);
    }
  };
  const one = [{ id: 'all' as const, label: 'All of it' }, ...(c.chosenNodes().length ? [{ id: 'selection' as const, label: 'What’s chosen' }] : []), ...(frames.length ? [{ id: 'frame' as const, label: 'One frame' }] : [])];
  return (
    <div className="d-slip-in">
      <h2>Save it as a picture or PDF</h2>
      <Field name="What"><PickOne<ExportScope> name="What" of={one} value={scope} onChange={setScope} /></Field>
      {scope === 'frame' && <Pick name="Which frame" menu={() => frames.map((f, i) => ({ label: f.label || `Frame ${i + 1}`, checked: f.id === frame, run: () => setFrame(f.id) }))}>{label}</Pick>}
      <Field name="As"><PickOne<'png' | 'pdf' | 'svg'> name="As" of={[{ id: 'png', label: 'Picture' }, { id: 'pdf', label: 'PDF' }, { id: 'svg', label: 'Drawing (SVG)' }]} value={as} onChange={setAs} /></Field>
      {as !== 'pdf' && <Field name="On"><PickOne<ExportBackground> name="On" of={[{ id: 'theme', label: 'Its paper' }, { id: 'white', label: 'White' }, { id: 'transparent', label: 'Nothing' }]} value={paper} onChange={setPaper} /></Field>}
      {as === 'pdf' && scope === 'all' && frames.length > 1 && <p className="d-slip-say">Each of its {frames.length} frames has a page of its own.</p>}
      <div className="d-slip-acts"><Btn kind="quiet" onClick={onClose}>Cancel</Btn><Btn kind="main" autoFocus disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save'}</Btn></div>
    </div>
  );
}

// ── Keys ──

const KEYS: [string, [string, string][]][] = [
  ['Tools', [['V', 'Choose and move'], ['H', 'Move the paper'], ['T', 'Words'], ['N', 'Card'], ['S', 'Sticky'], ['L', 'Arrow'], ['P', 'Pen'], ['Shift+H', 'Highlighter'], ['E', 'Eraser'], ['R', 'Shape'], ['F', 'Frame'], ['G', 'Group'], ['C', 'Comment']]],
  ['Cards', [['Enter', 'Write in it or open it'], ['Tab', 'The next sticky or branch'], ['Shift+Enter', 'One below'], ['Alt+Down', 'Another like it below, joined'], ['Mod+Right', 'Go to the next card along'], ['Mod+D', 'Duplicate'], ['Mod+A', 'Choose everything'], ['Delete', 'Delete'], ['Mod+Alt+C', 'Copy its look'], ['Mod+Alt+V', 'Give the copied look'], ['Mod+Z', 'Undo'], ['Mod+Shift+Z', 'Do it again']]],
  ['Looking', [['Space', 'Hold and drag to move the paper'], ['Shift+1', 'Show everything'], ['Shift+2', 'Show what’s chosen'], ['Shift+0', 'Actual size'], ['Mod+F', 'Find'], ['Shift+L', 'Everything on it'], ['Esc', 'Put the tool down']]],
];
const Keys = ({ onClose }: { onClose(): void }) => (
  <div className="d-slip-in cv-keys">
    <h2>Keys on a canvas</h2>
    <div>{KEYS.map(([title, all]) => <section key={title}><h3 className="d-sub">{title}</h3><dl>{all.map(([k, say]) => <div key={k}><dt>{say}</dt><dd><Key keys={k} /></dd></div>)}</dl></section>)}</div>
    <p className="d-slip-say">Hold Shift and drag to choose with a box. Hold Alt and drag a card to leave a copy behind.</p>
    <div className="d-slip-acts"><Btn autoFocus onClick={onClose}>Close</Btn></div>
  </div>
);

export function Slips({ c }: { c: Canvas }) {
  const slip = useCanvas(c, (s) => s.slip);
  if (!slip) return null;
  const shut = () => c.set({ slip: null });
  return (
    <Slip wide={slip === 'templates' || slip === 'keys'} name="Canvas" className="cv-dialog" onClose={shut}>
      {slip === 'all' ? <Everything c={c} onClose={shut} /> : slip === 'keys' ? <Keys onClose={shut} /> : slip === 'templates' ? (
        <Templates onClose={shut} onPick={({ nodes, edges, template }) => {
          shut();
          // On a canvas with things on it the template goes beside them.
          const old = c.board!.nodes.length;
          c.change({ type: 'apply-template', nodes, edges, replace: !old, templateId: template });
          requestAnimationFrame(() => c.view.fit(c.board!.nodes.slice(old), true));
        }} />
      ) : <SaveAs c={c} first={slip} onClose={shut} />}
    </Slip>
  );
}
