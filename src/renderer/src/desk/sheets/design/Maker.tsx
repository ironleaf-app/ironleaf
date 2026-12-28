// The workbench: the pages large, and one column beside them to change anything about them. Whatever is changed shows at
// once, and every step goes back.

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { fitsFor, FILES, KINDS, KIND_SHELVES, kindOf, makePages, savesAs, sectioned, styleOf, type FileKind, type Made, type Recipe } from '../../../../../shared/press';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { errorMessage } from '../../../lib/errors';
import * as A from '../../../state/actions';
import { docs } from '../../../state/docs';
import { attachExportToNote, isKeepNote } from '../../../state/share';
import { showError, toast } from '../../../state/store';
import type { TabState } from '../../../state/workspace';
import { openBrandKit } from '../../../views/assets/insert';
import { ViewHeader } from '../../../views/ViewHeader';
import { Btn, Field, Pick, PickOne, Switch, Tool, Wait, Word } from '../../kit/parts';
import { Leaf, useFaces } from './Drawn';
import type { From } from './from';
import { wearStyle, type Kept } from './kept';
import { figuresOf, Parts, waysOf } from './Parts';
import { Styles } from './Styles';
import { Whole } from './Whole';

type Size = 'one' | 'two' | 'all';
const SIZE = 'nv-design-size';
const SIDE = 'nv-design-side';
const EXAMPLES = ['Lead with what it costs', 'Make it shorter', 'Write it for somebody new to this', 'Say the risks first'];

export interface Asking {
  ready: boolean;
  busy: boolean;
  wrong: string;
  said: string;
  ask(words: string): void;
  stop(): void;
}

export function Maker({ tab, path, name, from, kept, ai, onChoose, onNote }: { tab: TabState; path: string; name: string; from: From | null; kept: Kept & { recipe: Recipe }; ai: Asking; onChoose(): void; onNote(): void }) {
  const { recipe, set } = kept;
  const kind = kindOf(recipe.kind);
  const style = styleOf(recipe.style);
  const [size, setSize] = useState<Size>(() => (localStorage.getItem(SIZE) as Size | null) ?? 'two');
  const [side, setSide] = useState<'parts' | 'style' | 'words'>(() => (['style', 'words'] as const).find((x) => x === localStorage.getItem(SIDE)) ?? 'parts');
  const [words, setWords] = useState('');
  const [whole, setWhole] = useState(false);
  const [at, setAt] = useState(0);
  const [saving, setSaving] = useState<FileKind | null>(null);
  const [saved, setSaved] = useState<{ file: string; keep: boolean } | null>(null);
  const pages = useRef<HTMLDivElement>(null);
  const faces = useFaces(recipe.style);
  // Typing stays quick on a long note: the pages follow a moment after.
  const later = useDeferredValue(recipe);
  const made = useMemo(() => (from && faces ? makePages(from.story, later, from.extra) : null), [from, later, faces]);
  // The pages as they were stay up while a new style's letters come.
  const shown = useRef<Made | null>(null);
  if (made) shown.current = made;
  const m = made ?? shown.current;

  useEffect(() => setSaved(null), [recipe]);
  // Which page is being looked at.
  useEffect(() => {
    const box = pages.current;
    if (!box) return;
    const watch = new IntersectionObserver(() => {
      const top = box.getBoundingClientRect().top;
      const all = [...box.querySelectorAll<HTMLElement>('.dn-page')];
      const i = all.findIndex((p) => p.getBoundingClientRect().bottom > top + 120);
      if (i >= 0) setAt(i);
    }, { root: box, threshold: [0, 0.25, 0.5, 0.75, 1] });
    for (const p of box.querySelectorAll('.dn-page')) watch.observe(p);
    return () => watch.disconnect();
  }, [m?.pages.length, size]);
  const go = (page: number) => pages.current?.querySelectorAll('.dn-page')[page]?.scrollIntoView({ block: 'start', behavior: 'smooth' });

  // The parts it is laid out in: a note with no headings may have been given some.
  const story = useMemo(() => (from ? sectioned(from.story, recipe.sections) : null), [from, recipe.sections]);
  const figures = useMemo(() => (story ? figuresOf(story) : new Map()), [story]);
  const onFigure = useMemo(() => (id: string, e: React.MouseEvent<HTMLButtonElement>) => {
    const f = figures.get(id);
    if (f) openMenu(e.currentTarget, waysOf(f, recipe, set));
  }, [figures, recipe, set]);

  const saves = from ? savesAs(kind, from.story) : [];
  const save = async (format: FileKind) => {
    if (!from) return;
    setSaving(format);
    try {
      const file = await window.nv.design.save({ ...from.input, recipe }, format, at);
      if (file) setSaved({ file, keep: isKeepNote(path, docs.text(path) ?? (await window.nv.notes.read(path).catch(() => ''))) });
    } catch (err) {
      showError(err);
    }
    setSaving(null);
  };
  const ask = (text: string) => {
    setWords('');
    ai.ask(text);
  };
  const kinds = (): MenuItem[] => {
    const best = new Set(from ? fitsFor(from.story).map((f) => f.kind) : []);
    return KIND_SHELVES.flatMap((shelf) => [{ heading: shelf }, ...KINDS.filter((k) => k.shelf === shelf && (!from || savesAs(k, from.story).length)).map((k): MenuItem => ({ label: k.name, checked: k.id === kind.id, hint: best.has(k.id) ? 'Suits this note' : undefined, run: () => set((r) => ({ ...r, kind: k.id })) }))]);
  };
  const wrong = m?.checks.filter((c) => !c.ok) ?? [];
  const put = (k: 'title' | 'dek' | 'by' | 'forWhom' | 'number' | 'version' | 'day0', v: string, plain = '') => set((r) => ({ ...r, [k]: v === plain ? undefined : v }), k);
  const changed = Object.keys(recipe).some((k) => !['kind', 'style', 'brand', 'day'].includes(k));

  return (
    <>
      <ViewHeader tab={tab} hideName>
        <Tool icon="undo" name="Undo" disabled={!kept.canUndo} onClick={kept.undo} />
        <Tool icon="redo" name="Do it again" disabled={!kept.canRedo} onClick={kept.redo} />
        <PickOne name="How large the pages are" value={size} onChange={(v) => (localStorage.setItem(SIZE, v), setSize(v))} of={[{ id: 'one', label: 'Large' }, { id: 'two', label: 'Whole pages' }, { id: 'all', label: 'All of them' }]} />
        <Tool icon="expand" name={kind.family === 'slides' ? 'Show the slides' : 'Over the whole screen'} disabled={!m} onClick={() => setWhole(true)} />
      </ViewHeader>
      <div
        className="dn-bench"
        onKeyDown={(e) => {
          if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
          const key = e.key.toLowerCase();
          const back = key === 'z' && !e.shiftKey;
          if (!back && key !== 'y' && !(key === 'z' && e.shiftKey)) return;
          e.preventDefault();
          e.stopPropagation();
          (back ? kept.undo : kept.redo)();
        }}
      >
        <div ref={pages} className="dn-sheets d-scroll" data-size={size} data-wide={(m && m.pages[0]?.w > m.pages[0]?.h) || undefined} data-one={m?.pages.length === 1 || undefined} data-page-scroll tabIndex={-1} aria-busy={!made || undefined}>
          {m ? m.pages.map((_, i) => <Leaf key={i} made={m} at={i} onFigure={onFigure} />) : <Wait lines={8} name="Laying it out" />}
        </div>
        <aside className="dn-side d-scroll" aria-label="What it is and how it looks">
          <header>
            <h1 className="d-title"><Pick name="What to make" menu={kinds}>{kind.name}</Pick></h1>
            <p>
              of <Pick name="Which note" menu={() => []} onClick={onNote}>{name}</Pick>
            </p>
            <p><Word onClick={onChoose}>See it as everything it could be</Word></p>
          </header>

          <section className="dn-ask" aria-label="Your AI">
            {ai.ready ? (
              <form onSubmit={(e) => (e.preventDefault(), ai.busy ? ai.stop() : ask(words))}>
                <textarea className="d-box" rows={2} value={words} disabled={ai.busy} aria-label="Tell your AI what you want" placeholder={changed ? 'What should be different?' : 'Who is it for? What should it lead with?'} onChange={(e) => setWords(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && (e.preventDefault(), words.trim() && ask(words))} />
                <p>
                  <Btn type="submit" kind={ai.busy ? undefined : 'main'}>{ai.busy ? 'Stop' : words.trim() ? 'Do that' : 'Write it for me'}</Btn>
                  {!ai.busy && !words && <Pick name="Ideas" menu={() => EXAMPLES.map((x) => ({ label: x, run: () => ask(x) }))}>Ideas</Pick>}
                  {ai.busy && <span role="status">Reading the note and writing it.</span>}
                </p>
              </form>
            ) : (
              <p className="d-said">Finished as it is. An AI can write its headline, summary and captions too. <Word onClick={() => A.openSettings('models')}>Connect one</Word></p>
            )}
            {ai.wrong && <p className="sl-wrong" role="alert">{ai.wrong}</p>}
            {ai.said && !ai.busy && <p className="dn-said" role="status">{ai.said} <Word onClick={kept.undo}>Undo it</Word></p>}
          </section>

          <PickOne name="Change" value={side} onChange={(v) => (localStorage.setItem(SIDE, v), setSide(v))} of={[{ id: 'parts', label: 'What’s on it' }, { id: 'style', label: 'How it looks' }, { id: 'words', label: 'Its words' }]} />

          {side === 'parts' && from && (
            <>
              <Parts story={story!} recipe={recipe} made={m} set={set} on={m?.pages[at]?.parts[0]} onGo={go} />
              {(recipe.order || recipe.hide?.length || recipe.heads || recipe.shown) && <p className="dn-back"><Word onClick={() => set((r) => ({ ...r, order: undefined, hide: undefined, heads: undefined, shown: undefined }))}>Put it back in the note’s own order</Word></p>}
            </>
          )}
          {side === 'style' && (
            <>
              <p className="dn-line"><b>{style.name}.</b> {style.line}.</p>
              <Styles names value={recipe.style} accent={recipe.brand ? (from?.input.accent ?? null) : null} onChange={(id) => (wearStyle(id), set((r) => ({ ...r, style: id })))} />
              <div className="dn-set">
                {from?.input.accent ? (
                  <label><span>In your brand’s colour<small>With your logo, when there is one</small></span><Switch on={!!recipe.brand} name="In your brand’s colour" onChange={(v) => set((r) => ({ ...r, brand: v || undefined }))} /></label>
                ) : (
                  <p><Word onClick={openBrandKit}>Set up your brand</Word> to have your own colour and logo on it.</p>
                )}
                {style.day && <label><span>On white paper<small>Kinder to a printer</small></span><Switch on={!!recipe.day} name="On white paper" onChange={(v) => set((r) => ({ ...r, day: v || undefined }))} /></label>}
              </div>
            </>
          )}
          {side === 'words' && from && (
            <div className="dn-words">
              <Field name="Title"><textarea className="d-box" rows={1} value={recipe.title ?? from.story.title} onChange={(e) => put('title', e.target.value.replace(/\n/g, ' '), from.story.title)} /></Field>
              <Field name="Under the title"><textarea className="d-box" rows={2} value={recipe.dek ?? from.story.dek} onChange={(e) => put('dek', e.target.value.replace(/\n/g, ' '), from.story.dek)} /></Field>
              <Field name="In short" help="A sentence on each line. They stand at the front."><textarea className="d-box" rows={3} value={recipe.short?.join('\n') ?? ''} onChange={(e) => { const v = e.target.value; set((r) => ({ ...r, short: v ? v.split('\n') : undefined }), 'short'); }} /></Field>
              <div className="d-form">
                <Field name="By"><input className="d-box" value={recipe.by ?? ''} onChange={(e) => put('by', e.target.value)} /></Field>
                <Field name="For"><input className="d-box" value={recipe.forWhom ?? ''} onChange={(e) => put('forWhom', e.target.value)} /></Field>
                <Field name="Number"><input className="d-box" value={recipe.number ?? ''} onChange={(e) => put('number', e.target.value)} /></Field>
                <Field name="Version"><input className="d-box" value={recipe.version ?? ''} onChange={(e) => put('version', e.target.value)} /></Field>
              </div>
            </div>
          )}

          <footer>
            {m && (
              <p className="dn-check" data-wrong={wrong.length > 0 || undefined}>
                {wrong.length ? wrong.map((c) => c.say).join('. ') : `${m.pages.length === 1 ? 'One page' : `${m.pages.length} ${kind.family === 'slides' ? 'slides' : 'pages'}`}, checked: nothing cut off, nothing too small to read`}.
                {m.left.length > 0 && <> There was no room for {m.left.join(', ')}. <Word onClick={() => set((r) => ({ ...r, kind: kind.family === 'sheet' ? 'report' : r.kind }))}>Make it a report</Word></>}
              </p>
            )}
            <p className="dn-saves">
              {saves.map((f, i) => <Btn key={f} kind={i ? undefined : 'main'} disabled={!!saving} title={FILES[f].line} onClick={() => void save(f)}>{saving === f ? 'Making it' : i ? FILES[f].name : `Save as ${FILES[f].name}`}</Btn>)}
            </p>
            {saved && (
              <p className="dn-said" role="status">
                Saved as {saved.file.split(/[\\/]/).pop()}. <Word onClick={() => void window.nv.exports.reveal(saved.file).catch(showError)}>Show it in its folder</Word>
                {saved.keep && <>, or <Word onClick={() => void attachExportToNote(path, saved.file).then((ok) => (ok ? (setSaved({ ...saved, keep: false }), toast('Kept with the note.')) : undefined), showError)}>keep it with the note</Word></>}.
              </p>
            )}
          </footer>
        </aside>
      </div>
      {whole && m && <Whole made={m} first={at} onClose={() => setWhole(false)} />}
    </>
  );
}

/** What the AI's answer left out, in words. */
export const droppedWords = (n: number): string => (n ? ` ${n === 1 ? 'One thing it wrote was' : `${n} things it wrote were`} left out: the note doesn’t say ${n === 1 ? 'it' : 'them'}.` : '');
export const wrongWords = (err: unknown): string => (/^Stopped\.?$/.test(errorMessage(err)) ? '' : errorMessage(err));
