// One block with its code beside it, alive as it is typed. A change is kept in its note as it is made; the first change to
// one that came with Ironleaf makes it yours.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { BlockCode, BlockFound, BlockNote } from '../../../../../shared/block-note';
import { startsNow } from '../../../../../shared/blocks-ready/names';
import { Btn, Field, PickOne } from '../../../desk/kit/parts';
import { errorMessage } from '../../../lib/errors';
import { showError, useApp } from '../../../state/store';
import { forgetBlocks } from '../known';
import { putInANote } from '../put';
import { CodeBox } from './CodeBox';
import { Describe } from './Describe';
import { LiveBlock } from './LiveBlock';

const PARTS = [
  { id: 'js', label: 'Script', kind: 'javascript' },
  { id: 'html', label: 'Page', kind: 'html' },
  { id: 'css', label: 'Style', kind: 'css' },
] as const;
type Part = keyof BlockCode;

/** What a script reads and changes by name, as far as its own words say. */
function touches(js: string): { reads: string[]; writes: string[] } {
  const names = (does: string) => [...new Set([...js.matchAll(new RegExp(`\\bblock\\.${does}\\(\\s*(['"])([^'"\\n]{1,60})\\1`, 'g'))].map((m) => m[2]))];
  return { reads: names('get'), writes: names('set') };
}
const listed = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]);

export function OneBlock({ block, onKept }: { block: BlockFound; onKept(path: string): void }) {
  const canEdit = useApp((s) => s.canEdit);
  const [note, setNote] = useState<BlockNote>({ about: block.about, starts: block.starts, ...block.code });
  const [ran, setRan] = useState<BlockCode>(block.code);
  const [source, setSource] = useState(() => startsNow(block.starts, new Date()));
  const [part, setPart] = useState<Part>('js');
  const [wrong, setWrong] = useState<{ words: string; line: number } | null>(null);
  const [kept, setKept] = useState('');
  const path = useRef(block.path);
  const dirty = useRef(false);
  const saving = useRef<Promise<unknown>>(Promise.resolve());

  // It starts again a moment after the last letter.
  useEffect(() => {
    if (ran.html === note.html && ran.css === note.css && ran.js === note.js) return;
    const t = window.setTimeout(() => (setWrong(null), setRan({ html: note.html, css: note.css, js: note.js })), 450);
    return () => window.clearTimeout(t);
  }, [note, ran]);

  const save = (next: BlockNote) => {
    dirty.current = false;
    saving.current = saving.current.then(async () => {
      try {
        path.current ??= await window.nv.make.keep(block.name);
        await window.nv.make.save(path.current, block.name, next);
        setKept('Kept');
        if (path.current && path.current !== block.path) onKept(path.current);
      } catch (e) {
        setKept(errorMessage(e));
      }
    });
  };
  const last = useRef(note);
  last.current = note;
  useEffect(() => {
    if (!dirty.current) return;
    const t = window.setTimeout(() => save(note), 1100);
    return () => window.clearTimeout(t);
  }, [note]);
  useEffect(() => () => void (dirty.current && save(last.current)), []);

  // Its note was changed somewhere else, in the note itself or on another PC.
  const { html, css, js } = block.code;
  useEffect(() => {
    const now = last.current;
    if (dirty.current || (now.html.trim() === html.trim() && now.css.trim() === css.trim() && now.js.trim() === js.trim())) return;
    setNote((n) => ({ ...n, html, css, js }));
  }, [html, css, js]);

  const change = (patch: Partial<BlockNote>) => {
    if (Object.entries(patch).every(([k, v]) => note[k as keyof BlockNote] === v)) return;
    dirty.current = true;
    setKept('');
    setNote((n) => ({ ...n, ...patch }));
  };
  const does = useMemo(() => touches(note.js), [note.js]);
  const mayType = block.may && canEdit;
  const { id, kind, label } = PARTS.find((p) => p.id === part)!;
  const said = [does.reads.length ? `reads ${listed(does.reads)}` : '', does.writes.length ? `changes ${listed(does.writes)}` : ''].filter(Boolean).join(' and ');
  return (
    <div className="x-make-one">
      <div className="x-make-shows">
        {block.may ? (
          <LiveBlock name={block.name} code={ran} source={source} ready={block.ready && ran === block.code} onSource={setSource} onWrong={(words, line) => (setWrong({ words: words.replace(/^Uncaught (?:\w*Error: )?/, ''), line }), line && setPart('js'))} />
        ) : (
          <p className="x-make-say">
            {block.known ? 'This block has changed since it last ran on this PC.' : 'This block hasn’t run on this PC.'}
            <Btn kind="quiet" onClick={() => void window.nv.make.allow(block.code, block.name).then(forgetBlocks, showError)}>Let it run</Btn>
          </p>
        )}
        <Field name="Its lines in a note" help={block.may ? 'These change as you use it, and it changes as you type here. Nothing here is written to a note.' : undefined}>
          <textarea className="d-box x-make-source" value={source} spellCheck={false} onChange={(e) => setSource(e.target.value)} />
        </Field>
        <div className="x-make-acts">
          <Btn kind="main" disabled={!block.may} onClick={() => void putInANote({ name: block.name, starts: note.starts, path: path.current })}>Put it in a note</Btn>
          {mayType && source.trim() !== note.starts.trim() && !/\{(?:today|day|week)/.test(note.starts) && <Btn kind="quiet" onClick={() => change({ starts: source })}>Start new ones with these</Btn>}
        </div>
        <p className="x-make-can">
          {said ? `Its script ${said}. ` : ''}It can change its own lines and nothing else: it can’t see your notes, open anything or reach the internet.
        </p>
      </div>
      <div className="x-make-inside">
        <div className="x-make-parts">
          <PickOne name="Which part of it" value={part} onChange={setPart} of={PARTS} />
          <span className="d-facts" role="status">{kept}</span>
        </div>
        <CodeBox key={id} kind={kind} name={label} value={note[id]} readOnly={!mayType} badLine={id === 'js' ? wrong?.line : 0} onChange={(v) => change({ [id]: v })} />
        {wrong && <p className="x-make-wrong" role="status">{wrong.line ? `Line ${wrong.line}: ` : ''}{wrong.words}</p>}
        {mayType && <Field name="What it is for"><input className="d-box" value={note.about} onChange={(e) => change({ about: e.target.value })} /></Field>}
        {mayType && <Describe from={{ name: block.name, note }} onKeep={(_name, next) => (change(next), setSource(startsNow(next.starts, new Date())))} />}
      </div>
    </div>
  );
}
